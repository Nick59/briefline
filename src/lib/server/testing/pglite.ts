import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { inject, onTestFinished } from 'vitest';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { Db, NUMBER_PARSERS, type Executor, type QueryResult } from '../db/connection.ts';

type Queryable = Pick<PGlite, 'query'>;

const toExecutor = (client: Queryable): Executor => ({
	async query(sql, values): Promise<QueryResult> {
		const result = await client.query<Record<string, unknown>>(sql, values);
		return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
	}
});

export const newPglite = (loadDataDir?: Blob) =>
	new PGlite({ loadDataDir, parsers: NUMBER_PARSERS });

export function pgliteDb(client: PGlite): Db {
	return new Db({
		...toExecutor(client),
		transaction: (fn) => client.transaction((tx) => fn(toExecutor(tx))),
		migrate: (folder) => migrate(drizzle(client), { migrationsFolder: folder }),
		close: () => client.close()
	});
}

interface Slot {
	client: PGlite;
	db: Db;
}

const free: Slot[] = [];

async function boot(): Promise<Slot> {
	const client = newPglite(new Blob([readFileSync(inject('pgliteTemplate'))]));
	await client.waitReady;
	return { client, db: pgliteDb(client) };
}

async function reset({ client }: Slot) {
	await client.exec(`
		DO $$ DECLARE tables text;
		BEGIN
			SELECT string_agg(format('%I', tablename), ', ') INTO tables FROM pg_tables WHERE schemaname = 'public';
			EXECUTE 'TRUNCATE ' || tables || ' RESTART IDENTITY CASCADE';
		END $$;
		INSERT INTO activity_counter (id, value) VALUES (1, 0);
	`);
}

/**
 * An empty migrated database. Booting Postgres in WASM is slow, so instances are cleaned and reused
 * once the test that took one has finished.
 */
export async function testDb(): Promise<Db> {
	const slot = free.pop() ?? (await boot());
	onTestFinished(async () => {
		await reset(slot);
		free.push(slot);
	});
	return slot.db;
}
