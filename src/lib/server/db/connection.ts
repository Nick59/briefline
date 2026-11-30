import { AsyncLocalStorage } from 'node:async_hooks';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { ConflictError, InvalidInputError } from '../core/errors.ts';
import { currentViewer, viewerTeams } from '../core/viewer.ts';

export type Params = Record<string, unknown> | unknown[];

export interface QueryResult {
	rows: Record<string, unknown>[];
	rowCount: number;
}

export interface Executor {
	query(sql: string, values: unknown[]): Promise<QueryResult>;
}

/** What `Db` needs from a Postgres client: node-postgres in production, PGlite in tests. */
export interface Driver extends Executor {
	transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T>;
	migrate(folder: string): Promise<void>;
	close(): Promise<void>;
}

// Resolved from the working directory because the production build bundles this module away from the sources.
export const MIGRATIONS_FOLDER = join(process.cwd(), 'drizzle');

// int8 (count, sum) and numeric come back as strings by default.
const INT8 = 20;
const NUMERIC = 1700;
export const NUMBER_PARSERS = { [INT8]: Number, [NUMERIC]: Number };

interface Scope {
	tx: Executor;
	open: boolean;
	afterCommit: (() => Promise<void> | void)[];
	beforeCommit: (() => Promise<void>)[];
	state: Map<object, unknown>;
}

const MAX_ATTEMPTS = 3;
// deadlock_detected and serialization_failure: Postgres rolled the transaction back and a rerun can succeed.
const isRetryable = (error: unknown) =>
	typeof error === 'object' &&
	error !== null &&
	'code' in error &&
	(error.code === '40P01' || error.code === '40001');

export class Db {
	// `open` goes false when the transaction ends, so work that outlives it falls back to the pool.
	readonly #transactions = new AsyncLocalStorage<Scope>();

	constructor(private readonly driver: Driver) {}

	/** The open transaction of the current async context, or the pool. */
	get executor(): Executor {
		const scope = this.#transactions.getStore();
		return scope?.open ? scope.tx : this.driver;
	}

	get inTransaction(): boolean {
		return this.#transactions.getStore()?.open === true;
	}

	/**
	 * Nested calls reuse the open transaction. Concurrent callers each get their own. A top-level
	 * transaction that Postgres aborts for a deadlock reruns its body, so the body must keep its side
	 * effects outside the database in `afterCommit`.
	 */
	async transaction<T>(fn: () => Promise<T>): Promise<T> {
		if (this.inTransaction) return await fn();
		for (let attempt = 1; ; attempt++) {
			try {
				return await this.#attempt(fn);
			} catch (error) {
				if (attempt >= MAX_ATTEMPTS || !isRetryable(error)) throw error;
			}
		}
	}

	async #attempt<T>(fn: () => Promise<T>): Promise<T> {
		const scope: Scope = {
			tx: undefined as unknown as Executor,
			open: true,
			afterCommit: [],
			beforeCommit: [],
			state: new Map()
		};
		const result = await this.driver.transaction(async (tx) => {
			scope.tx = tx;
			try {
				return await this.#transactions.run(scope, async () => {
					const value = await fn();
					for (let i = 0; i < scope.beforeCommit.length; i++) await scope.beforeCommit[i]();
					return value;
				});
			} finally {
				scope.open = false;
			}
		});
		for (const callback of scope.afterCommit) {
			try {
				await callback();
			} catch (error) {
				console.error('[db] after-commit callback failed', error);
			}
		}
		return result;
	}

	/** Runs inside the outermost open transaction, after its body and just before COMMIT, in registration order. */
	beforeCommit(fn: () => Promise<void>): void {
		const scope = this.#transactions.getStore();
		if (!scope?.open) throw new Error('beforeCommit needs an open transaction');
		scope.beforeCommit.push(fn);
	}

	/** State that lives as long as the open outermost transaction. */
	txState<T>(key: object, init: () => T): T {
		const scope = this.#transactions.getStore();
		if (!scope?.open) throw new Error('txState needs an open transaction');
		if (!scope.state.has(key)) scope.state.set(key, init());
		return scope.state.get(key) as T;
	}

	/** Runs once the outermost open transaction has committed, never when it rolls back; at once outside one. */
	async afterCommit(fn: () => Promise<void> | void): Promise<void> {
		const scope = this.#transactions.getStore();
		if (scope?.open) scope.afterCommit.push(fn);
		else await fn();
	}

	async migrate(): Promise<void> {
		return await this.driver.migrate(MIGRATIONS_FOLDER);
	}

	async close(): Promise<void> {
		return await this.driver.close();
	}
}

export function openDatabase(url: string): Db {
	const pool = new pg.Pool({
		connectionString: url,
		types: {
			getTypeParser: ((oid: number, format?: 'text' | 'binary') =>
				NUMBER_PARSERS[oid as keyof typeof NUMBER_PARSERS] ??
				pg.types.getTypeParser(oid, format as 'text')) as typeof pg.types.getTypeParser
		}
	});
	pool.on('error', (error) => console.error('[db] idle client failed', error));
	const toResult = (r: pg.QueryResult): QueryResult => ({
		rows: r.rows,
		rowCount: r.rowCount ?? 0
	});
	return new Db({
		query: async (sql, values) => toResult(await pool.query(sql, values)),
		async transaction(fn) {
			const client = await pool.connect();
			try {
				await client.query('BEGIN');
				const result = await fn({
					query: async (sql, values) => toResult(await client.query(sql, values))
				});
				// An aborted transaction answers COMMIT with ROLLBACK and no error.
				if ((await client.query('COMMIT')).command === 'ROLLBACK')
					throw new Error('The transaction was rolled back by the database');
				return result;
			} catch (error) {
				await client.query('ROLLBACK').catch(() => {});
				throw error;
			} finally {
				client.release();
			}
		},
		migrate: (folder) => migratePg(drizzle(pool), { migrationsFolder: folder }),
		close: () => pool.end()
	});
}

/**
 * Turns `:name` (and `?` with an array) into `$n`. Quoted text, identifiers, comments and `::` casts
 * are left alone, and a name used twice shares one parameter.
 */
export function compile(sql: string, params: Params = {}): { text: string; values: unknown[] } {
	const values: unknown[] = [];
	const indexes = new Map<string, number>();
	const positional = Array.isArray(params);
	let text = '';
	for (let i = 0; i < sql.length;) {
		const char = sql[i];
		const next = sql[i + 1];
		if (char === "'" || char === '"') {
			let end = i + 1;
			while (end < sql.length) {
				if (sql[end] === char) {
					if (sql[end + 1] === char) end++;
					else break;
				}
				end++;
			}
			text += sql.slice(i, end + 1);
			i = end + 1;
		} else if (char === '-' && next === '-') {
			const end = sql.indexOf('\n', i);
			const stop = end === -1 ? sql.length : end;
			text += sql.slice(i, stop);
			i = stop;
		} else if (char === '/' && next === '*') {
			const end = sql.indexOf('*/', i + 2);
			const stop = end === -1 ? sql.length : end + 2;
			text += sql.slice(i, stop);
			i = stop;
		} else if (char === ':' && next === ':') {
			text += '::';
			i += 2;
		} else if (char === ':' && next !== undefined && /[A-Za-z_]/.test(next)) {
			let end = i + 1;
			while (end < sql.length && /\w/.test(sql[end])) end++;
			const name = sql.slice(i + 1, end);
			if (positional) throw new Error(`Named parameter :${name} in a positional query`);
			let index = indexes.get(name);
			if (index === undefined) {
				if (!(name in params)) throw new Error(`Missing SQL parameter :${name}`);
				values.push(normalize((params as Record<string, unknown>)[name]));
				index = values.length;
				indexes.set(name, index);
			}
			text += `$${index}`;
			i = end;
		} else if (char === '?' && positional) {
			if (values.length >= params.length) throw new Error('Missing SQL parameter for ?');
			values.push(normalize(params[values.length]));
			text += `$${values.length}`;
			i++;
		} else {
			text += char;
			i++;
		}
	}
	return { text, values };
}

const normalize = (value: unknown) => (value === undefined ? null : value);

/** Binds the viewer-scoped parameters, so scoped SQL never runs without a viewer. */
function scoped(sql: string, params: Params): Params {
	if (Array.isArray(params)) return params;
	let bound = params;
	if (sql.includes(':viewerTeams')) bound = { ...bound, viewerTeams: viewerTeams() };
	if (sql.includes(':viewerUserId')) bound = { ...bound, viewerUserId: currentViewer().userId };
	return bound;
}

/**
 * The one place database errors that a request can cause become domain errors, so they answer 4xx
 * wherever the statement ran. foreign_key_violation: the row a change points at, or a row that
 * blocks a delete, changed in the meantime. 22021 and 22P05: U+0000 in text, which Postgres cannot store.
 */
function toDomainError(error: unknown): unknown {
	const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
	if (code === '23503')
		return new ConflictError('Related data changed or is still in use; reload and try again');
	if (code === '22021' || code === '22P05')
		return new InvalidInputError('Text cannot contain the null character (U+0000)');
	return error;
}

async function query(db: Db, text: string, values: unknown[]): Promise<QueryResult> {
	try {
		return await db.executor.query(text, values);
	} catch (error) {
		throw toDomainError(error);
	}
}

export async function all<T>(db: Db, sql: string, params: Params = {}): Promise<T[]> {
	const { text, values } = compile(sql, scoped(sql, params));
	return (await query(db, text, values)).rows as T[];
}

export async function one<T>(db: Db, sql: string, params: Params = {}): Promise<T | undefined> {
	return (await all<T>(db, sql, params))[0];
}

/** `changes` is the number of rows the statement inserted, updated or deleted. */
export async function run(db: Db, sql: string, params: Params = {}): Promise<{ changes: number }> {
	const { text, values } = compile(sql, scoped(sql, params));
	return { changes: (await query(db, text, values)).rowCount };
}

/** Serializes work that has no row to lock, such as appending to an ordered list. Held until the transaction ends. */
export async function advisoryLock(db: Db, key: string): Promise<void> {
	await run(db, 'SELECT pg_advisory_xact_lock(hashtext(:key))', { key });
}

export const transaction = <T>(db: Db, fn: () => Promise<T>): Promise<T> => db.transaction(fn);

export function toJson(value: unknown): string | null {
	return value === null || value === undefined ? null : JSON.stringify(value);
}

export function fromJson<T>(value: unknown, fallback: T): T {
	if (typeof value !== 'string' || value === '') return fallback;
	try {
		return JSON.parse(value) as T;
	} catch {
		return fallback;
	}
}
