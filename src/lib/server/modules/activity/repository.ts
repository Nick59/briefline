import type { Activity, ExternalRef, Page } from '#lib/shared/domain/types.ts';
import {
	all,
	fromJson,
	one,
	run,
	toJson,
	transaction,
	type Db,
	type Params
} from '../../db/connection.ts';
import { projectVisible } from '../../core/viewer.ts';

interface ActivityRow {
	id: string;
	project_id: string;
	epic_id: string | null;
	task_id: string | null;
	actor: string | null;
	source: string | null;
	action: string;
	message: string;
	data: string;
	created_at: string;
	task_ref: string | null;
	epic_ref: string | null;
	project_key: string | null;
	epic_key: string | null;
	task_key: string | null;
	seq: number;
	session_id: string | null;
}

// A deleted task leaves task_id null, so the epic ref must not stand in for it on task events.
const ticketOf = (row: ActivityRow): ExternalRef | undefined => {
	const raw = row.task_id ? row.task_ref : row.action.startsWith('epic.') ? row.epic_ref : null;
	const ref = fromJson<Partial<ExternalRef> | null>(raw, null);
	return ref?.key
		? { provider: ref.provider ?? '', key: ref.key, url: ref.url ?? null }
		: undefined;
};

const targetOf = (row: ActivityRow): Activity['target'] =>
	row.project_key
		? { projectKey: row.project_key, epicKey: row.epic_key, taskKey: row.task_key }
		: null;

const toActivity = (row: ActivityRow): Activity => ({
	id: row.id,
	projectId: row.project_id,
	epicId: row.epic_id,
	taskId: row.task_id,
	actor: row.actor,
	source: row.source,
	action: row.action,
	message: row.message,
	data: fromJson<Record<string, unknown>>(row.data, {}),
	ticket: ticketOf(row),
	target: targetOf(row),
	sessionId: row.session_id,
	createdAt: row.created_at
});

const PENDING = {};

/**
 * Excludes what the viewer did themselves, matched by user id so that two people with one display name,
 * or two users running the same agent name, never hide each other's work. Binds `:selfAgent` (null for a person).
 */
export const NOT_SELF = `NOT COALESCE(a.user_id = :viewerUserId AND (CASE WHEN :selfAgent::text IS NULL
		THEN position(':' in a.actor) = 0 ELSE a.actor = :selfAgent::text END), false)
	AND (:selfAgent::text IS NOT NULL OR a.source IS DISTINCT FROM 'seed')`;

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;
export const MAX_ACTIVITY_LIST_SIZE = 200;

export interface ActivityFilter {
	projectId?: string;
	epicId?: string;
	taskId?: string;
	sessionId?: string;
	/** Only entries whose action starts with this. */
	actionPrefix?: string;
	/** Only entries with this sequence number or a higher one. */
	sinceSeq?: number;
	actor?: string;
	/** Only entries by people (no `:` in the actor), or only entries by agents. */
	who?: 'people' | 'agents';
	/**
	 * Leaves out the viewer's own entries: those of their user under the given agent name, or, without
	 * `agent`, those of any person. A person's view also leaves out the demo seed.
	 */
	excludeSelf?: { agent?: string };
	/** Oldest first instead of newest first. */
	ascending?: boolean;
	limit?: number;
	offset?: number;
}

export class ActivityRepository {
	constructor(private readonly db: Db) {}

	/** The entry is numbered just before the transaction commits, see `numberPending`. */
	async insert(activity: Omit<Activity, 'target'> & { userId: string | null }): Promise<void> {
		await transaction(this.db, async () => {
			const pending = this.db.txState(PENDING, () => ({
				ids: [] as string[],
				range: null as { first: number; last: number } | null
			}));
			if (pending.ids.length === 0) this.db.beforeCommit(() => this.numberPending(pending));
			pending.ids.push(activity.id);
			await this.insertEntry(activity);
		});
	}

	/** Sequence numbers of this transaction's entries. Only set once they are numbered, in a before-commit step. */
	pendingRange(): { first: number; last: number } {
		const range = this.db.txState(PENDING, () => ({ ids: [], range: null })).range;
		if (!range) throw new Error('Activity is numbered before commit');
		return range;
	}

	async actors(): Promise<string[]> {
		return (
			await all<{ actor: string }>(
				this.db,
				`SELECT DISTINCT actor FROM activity a WHERE a.actor IS NOT NULL AND ${projectVisible('a.project_id')} ORDER BY actor`
			)
		).map((row) => row.actor);
	}

	/**
	 * Counter table rather than rowid: rowids are reused after the newest rows are deleted (for example
	 * by a cascade), which would move a stored cursor past entries it has never returned. The counter
	 * row is locked only here, at the end, so a transaction never waits on other rows while holding it,
	 * and entries become visible in sequence order because the lock lasts until COMMIT.
	 */
	private async numberPending(pending: {
		ids: string[];
		range: { first: number; last: number } | null;
	}) {
		const { value } = (await one<{ value: number }>(
			this.db,
			'UPDATE activity_counter SET value = value + :n WHERE id = 1 RETURNING value',
			{ n: pending.ids.length }
		))!;
		const first = value - pending.ids.length + 1;
		await run(
			this.db,
			`UPDATE activity a SET seq = :first + o.ord - 1
			 FROM unnest(:ids::text[]) WITH ORDINALITY AS o(id, ord) WHERE a.id = o.id`,
			{ first, ids: pending.ids }
		);
		pending.range = { first, last: value };
	}

	private async insertEntry(
		activity: Omit<Activity, 'target'> & { userId: string | null }
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO activity (id, project_id, epic_id, task_id, actor, source, action, message, data, created_at, session_id, user_id)
			 VALUES (:id, :projectId, :epicId, :taskId, :actor, :source, :action, :message, :data, :createdAt, :sessionId, :userId)`,
			{
				id: activity.id,
				projectId: activity.projectId,
				epicId: activity.epicId,
				taskId: activity.taskId,
				actor: activity.actor,
				source: activity.source,
				action: activity.action,
				message: activity.message,
				data: toJson(activity.data) ?? '{}',
				createdAt: activity.createdAt,
				sessionId: activity.sessionId,
				userId: activity.userId
			}
		);
	}

	async list(filter: ActivityFilter): Promise<Page<Activity>> {
		const where: string[] = [projectVisible('a.project_id')];
		const params: Params = {};
		for (const [column, key] of [
			['project_id', 'projectId'],
			['epic_id', 'epicId'],
			['task_id', 'taskId'],
			['session_id', 'sessionId']
		] as const) {
			const value = filter[key];
			if (value) {
				where.push(`a.${column} = :${key}`);
				params[key] = value;
			}
		}
		if (filter.actionPrefix) {
			where.push('starts_with(a.action, :actionPrefix)');
			params.actionPrefix = filter.actionPrefix;
		}
		if (filter.sinceSeq !== undefined) {
			where.push('a.seq >= :sinceSeq');
			params.sinceSeq = filter.sinceSeq;
		}
		if (filter.actor) {
			where.push('a.actor = :actor');
			params.actor = filter.actor;
		}
		if (filter.who) {
			// Internal entries have no actor, so they are neither a person's nor an agent's.
			const person = "(position(':' in a.actor) = 0 AND a.actor NOT IN ('api', 'mcp'))";
			where.push(filter.who === 'people' ? person : `(a.source IS NULL AND NOT ${person})`);
		}
		if (filter.excludeSelf) {
			where.push(NOT_SELF);
			params.selfAgent = filter.excludeSelf.agent ?? null;
		}
		const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
		const total = (
			await all<{ n: number }>(this.db, `SELECT COUNT(*) AS n FROM activity a ${clause}`, params)
		)[0].n;
		const items = (
			await all<ActivityRow>(
				this.db,
				`SELECT a.*, t.external_ref AS task_ref, e.external_ref AS epic_ref,
			        p.key AS project_key, e.key AS epic_key, t.key AS task_key
			 FROM activity a
			 LEFT JOIN tasks t ON t.id = a.task_id
			 LEFT JOIN epics e ON e.id = a.epic_id
			 LEFT JOIN projects p ON p.id = a.project_id
			 ${clause} ORDER BY a.seq ${filter.ascending ? 'ASC' : 'DESC'} LIMIT :limit OFFSET :offset`,
				{
					...params,
					limit: Math.min(filter.limit ?? DEFAULT_PAGE_SIZE, MAX_ACTIVITY_LIST_SIZE),
					offset: Math.max(filter.offset ?? 0, 0)
				}
			)
		).map(toActivity);
		return { items, total };
	}

	async head(): Promise<number> {
		return (await one<{ value: number }>(
			this.db,
			'SELECT value FROM activity_counter WHERE id = 1'
		))!.value;
	}
}
