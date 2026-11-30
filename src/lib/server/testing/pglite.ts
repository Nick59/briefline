import { PGlite } from '@electric-sql/pglite';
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

let template: Promise<Blob> | undefined;

/** One migrated data directory per worker, so each test boots from a copy instead of migrating again. */
export async function testDb(): Promise<Db> {
	template ??= (async () => {
		const seed = newPglite();
		await pgliteDb(seed).migrate();
		const dump = await seed.dumpDataDir('none');
		await seed.close();
		return dump;
	})();
	const client = newPglite(await template);
	await client.waitReady;
	return pgliteDb(client);
}
