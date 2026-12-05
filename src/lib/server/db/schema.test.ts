import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { insertTeam, newPglite, pgliteDb, testDb } from '../testing/pglite.ts';
import { all, run } from './connection.ts';
import * as schema from './schema/index.ts';

const tables = Object.values(schema).filter((value) => is(value, PgTable)) as PgTable[];

describe('schema', () => {
	it('matches the tables and columns the migrations create', async () => {
		const db = await testDb();
		const rows = await all<{ table_name: string; column_name: string }>(
			db,
			`SELECT table_name, column_name FROM information_schema.columns
			 WHERE table_schema = 'public' ORDER BY table_name, column_name`
		);
		const actual = rows.map((r) => `${r.table_name}.${r.column_name}`);
		const expected = tables.flatMap((table) => {
			const config = getTableConfig(table);
			return config.columns.map((column) => `${config.name}.${column.name}`);
		});
		expect(actual).toEqual(expected.sort());
	});

	it('migrating twice changes nothing', async () => {
		const client = newPglite();
		const db = pgliteDb(client);
		await db.migrate();
		await db.migrate();
		const counters = await all<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM activity_counter');
		expect(counters[0].n).toBe(1);
	});

	it('records a spec version when the content changes', async () => {
		const db = await testDb();
		await run(
			db,
			`INSERT INTO projects (id, team_id, key, name, created_at, updated_at) VALUES ('p', '${await insertTeam(db)}', 'P', 'P', 't', 't')`
		);
		await run(
			db,
			`INSERT INTO specs (id, project_id, title, content, position, created_at, updated_at)
			 VALUES ('s', 'p', 'T', 'one', 0, 't', 't')`
		);
		await run(db, `UPDATE specs SET title = 'T2' WHERE id = 's'`);
		await run(db, `UPDATE specs SET content = 'two' WHERE id = 's'`);
		const versions = await all<{ content: string }>(db, 'SELECT content FROM spec_versions');
		expect(versions).toEqual([{ content: 'one' }]);
	});
});
