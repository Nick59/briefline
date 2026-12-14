import { describe, expect, it } from 'vitest';
import { testDb } from '../testing/pglite.ts';
import { all, compile, Db, one, run, transaction, type Driver } from './connection.ts';

describe('compile', () => {
	it('numbers named parameters and reuses a repeated name', () => {
		expect(compile('SELECT :a, :b, :a', { a: 1, b: 2 })).toEqual({
			text: 'SELECT $1, $2, $1',
			values: [1, 2]
		});
	});

	it('leaves casts, quoted text, identifiers and comments alone', () => {
		const { text, values } = compile(
			`SELECT :v::int, ':no', "a:b", 'it''s :no' -- :no\n/* :no */ FROM t WHERE x = :v`,
			{ v: 5 }
		);
		expect(text).toBe(
			`SELECT $1::int, ':no', "a:b", 'it''s :no' -- :no\n/* :no */ FROM t WHERE x = $1`
		);
		expect(values).toEqual([5]);
	});

	it('numbers ? placeholders of an array and turns undefined into null', () => {
		expect(compile('a = ? AND b = ?', ['x', undefined])).toEqual({
			text: 'a = $1 AND b = $2',
			values: ['x', null]
		});
	});

	it('rejects a parameter that was not given', () => {
		expect(() => compile('SELECT :missing', {})).toThrow(/:missing/);
	});
});

describe('transactions', () => {
	const setup = async () => {
		const db = await testDb();
		await run(db, 'DROP TABLE IF EXISTS t');
		await run(db, 'CREATE TABLE t (n integer)');
		return db;
	};
	const count = async (db: Awaited<Awaited<ReturnType<typeof setup>>>) =>
		(await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM t'))!.n;

	it('rolls back when the callback throws', async () => {
		const db = await setup();
		await expect(
			transaction(db, async () => {
				await run(db, 'INSERT INTO t VALUES (1)');
				throw new Error('boom');
			})
		).rejects.toThrow('boom');
		expect(await count(db)).toBe(0);
	});

	it('reuses the open transaction when nested', async () => {
		const db = await setup();
		await expect(
			transaction(db, async () => {
				await transaction(db, () => run(db, 'INSERT INTO t VALUES (1)'));
				throw new Error('outer');
			})
		).rejects.toThrow('outer');
		expect(await count(db)).toBe(0);
	});

	it('keeps interleaved transactions apart', async () => {
		const db = await setup();
		const failing = transaction(db, async () => {
			await run(db, 'INSERT INTO t VALUES (1)');
			await new Promise((resolve) => setTimeout(resolve, 10));
			throw new Error('rolled back');
		});
		const committing = transaction(db, async () => {
			await run(db, 'INSERT INTO t VALUES (2)');
		});
		await expect(failing).rejects.toThrow();
		await committing;
		expect((await all<{ n: number }>(db, 'SELECT n FROM t')).map((r) => r.n)).toEqual([2]);
	});

	it('reads counts as numbers and reports changed rows', async () => {
		const db = await setup();
		await run(db, 'INSERT INTO t VALUES (1), (2)');
		expect(await count(db)).toBe(2);
		expect((await run(db, 'DELETE FROM t')).changes).toBe(2);
	});
});

describe('transaction retries', () => {
	const fakeDb = () => {
		const executor = { query: async () => ({ rows: [], rowCount: 0 }) };
		return new Db({
			...executor,
			transaction: (fn) => fn(executor),
			migrate: async () => {},
			close: async () => {}
		} satisfies Driver);
	};
	const failure = (code: string) => Object.assign(new Error('failed'), { code });

	it('reruns a transaction that was a deadlock victim, dropping the failed attempt after-commit work', async () => {
		const db = fakeDb();
		const committed: number[] = [];
		let attempts = 0;
		const result = await db.transaction(async () => {
			const attempt = ++attempts;
			await db.afterCommit(() => void committed.push(attempt));
			if (attempt === 1) throw failure('40P01');
			return attempt;
		});
		expect({ result, committed }).toEqual({ result: 2, committed: [2] });
	});

	it('gives up after three deadlocks and does not rerun other errors', async () => {
		const db = fakeDb();
		let deadlocks = 0;
		await expect(
			db.transaction(async () => {
				deadlocks++;
				throw failure('40P01');
			})
		).rejects.toMatchObject({ code: '40P01' });
		expect(deadlocks).toBe(3);
		let others = 0;
		await expect(
			db.transaction(async () => {
				others++;
				throw failure('23505');
			})
		).rejects.toMatchObject({ code: '23505' });
		expect(others).toBe(1);
	});
});

describe('database errors a request can cause', () => {
	it('answers 409 for a foreign key violation and 400 for U+0000', async () => {
		const db = await testDb();
		await run(db, 'DROP TABLE IF EXISTS child, parent');
		await run(db, 'CREATE TABLE parent (id integer PRIMARY KEY)');
		await run(db, 'CREATE TABLE child (parent_id integer REFERENCES parent(id))');
		await expect(run(db, 'INSERT INTO child VALUES (1)')).rejects.toMatchObject({ status: 409 });
		await expect(run(db, 'SELECT :t::text', { t: 'a\u0000b' })).rejects.toMatchObject({
			status: 400
		});
	});
});
