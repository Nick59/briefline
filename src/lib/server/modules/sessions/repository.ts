import type { SessionRecap, SessionSummary } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db, type Params } from '../../db/connection.ts';
import { projectVisible } from '../../core/viewer.ts';

interface SessionRow {
	id: string;
	actor: string;
	client_name: string | null;
	client_version: string | null;
	repo: string | null;
	name: string | null;
	role: string | null;
	summary: string | null;
	started_at: string;
	last_seen_at: string;
	ended_at: string | null;
}

interface StatsRow {
	session_id: string;
	activity_count: number;
	stage_changes: number;
	tasks_done: number;
	tasks_created: number;
	epics_created: number;
	specs_added: number;
	specs_updated: number;
	threads_opened: number;
	replies: number;
	answers: number;
	images: number;
}

interface ProjectRow {
	session_id: string;
	id: string;
	key: string;
	name: string;
}

export interface SessionFilter {
	actor?: string;
	/** Also lists sessions that recorded no activity. */
	includeEmpty?: boolean;
	limit: number;
	offset: number;
}

export interface LatestFilter {
	actor?: string;
	projectId?: string;
	excludeId?: string | null;
}

export interface Registration {
	repo: string;
	name: string;
	role: string | null;
}

export interface ClientInfo {
	name?: string | null;
	version?: string | null;
}

const EMPTY_RECAP: SessionRecap = {
	stageChanges: 0,
	tasksDone: 0,
	tasksCreated: 0,
	epicsCreated: 0,
	specsAdded: 0,
	specsUpdated: 0,
	threadsOpened: 0,
	replies: 0,
	answers: 0,
	images: 0
};

export class SessionRepository {
	constructor(private readonly db: Db) {}

	async insert(id: string, actor: string, at: string, client: ClientInfo = {}): Promise<void> {
		await run(
			this.db,
			`INSERT INTO agent_sessions (id, user_id, actor, client_name, client_version, started_at, last_seen_at)
			 VALUES (:id, :viewerUserId, :actor, :name, :version, :at, :at) ON CONFLICT (id) DO NOTHING`,
			{ id, actor, name: client.name ?? null, version: client.version ?? null, at }
		);
	}

	/** False when the id belongs to another user's session. */
	async touch(id: string, at: string): Promise<boolean> {
		const { changes } = await run(
			this.db,
			'UPDATE agent_sessions SET last_seen_at = :at WHERE id = :id AND user_id = :viewerUserId',
			{ id, at }
		);
		return changes > 0;
	}

	async end(id: string, at: string): Promise<void> {
		await run(
			this.db,
			'UPDATE agent_sessions SET ended_at = :at, last_seen_at = :at WHERE id = :id AND user_id = :viewerUserId AND ended_at IS NULL',
			{ id, at }
		);
	}

	/** Null once the session ended: a claimed name must not outlive the session that held it. */
	async actorOf(id: string): Promise<string | null> {
		return (
			(
				await one<{ actor: string }>(
					this.db,
					'SELECT actor FROM agent_sessions WHERE id = :id AND user_id = :viewerUserId AND ended_at IS NULL',
					{ id }
				)
			)?.actor ?? null
		);
	}

	async endHolders(actor: string, exceptId: string, at: string): Promise<void> {
		await run(
			this.db,
			`UPDATE agent_sessions SET ended_at = :at, last_seen_at = :at
			 WHERE user_id = :viewerUserId AND actor = :actor AND id IS DISTINCT FROM :exceptId AND ended_at IS NULL`,
			{ actor, exceptId, at }
		);
	}

	/** Whether another session that has not ended and was seen since `cutoff` uses this actor. */
	async actorHeld(actor: string, exceptId: string | null, cutoff: string): Promise<boolean> {
		return !!(await one(
			this.db,
			`SELECT 1 AS found FROM agent_sessions
			 WHERE user_id = :viewerUserId AND actor = :actor AND id IS DISTINCT FROM :exceptId AND ended_at IS NULL AND last_seen_at > :cutoff`,
			{ actor, exceptId, cutoff }
		));
	}

	async register(id: string, actor: string, registration: Registration): Promise<void> {
		await run(
			this.db,
			'UPDATE agent_sessions SET actor = :actor, repo = :repo, name = :name, role = :role WHERE id = :id AND user_id = :viewerUserId',
			{ id, actor, ...registration }
		);
	}

	/** The latest registration of each agent name. */
	async registrations(): Promise<Map<string, Registration>> {
		return new Map(
			(
				await all<SessionRow>(
					this.db,
					'SELECT actor, repo, name, role FROM agent_sessions WHERE repo IS NOT NULL AND user_id = :viewerUserId ORDER BY last_seen_at'
				)
			).map((row) => [row.actor, { repo: row.repo!, name: row.name!, role: row.role }])
		);
	}

	async cursor(id: string): Promise<number | null> {
		return (
			(
				await one<{ seq: number }>(
					this.db,
					`SELECT c.seq FROM session_cursors c JOIN agent_sessions s ON s.id = c.session_id
					 WHERE c.session_id = :id AND s.user_id = :viewerUserId`,
					{ id }
				)
			)?.seq ?? null
		);
	}

	async setCursor(id: string, seq: number): Promise<void> {
		await run(
			this.db,
			`INSERT INTO session_cursors (session_id, seq)
			 SELECT id, :seq FROM agent_sessions WHERE id = :id AND user_id = :viewerUserId
			 ON CONFLICT(session_id) DO UPDATE SET seq = :seq`,
			{ id, seq }
		);
	}

	async actors(): Promise<string[]> {
		return (
			await all<{ actor: string }>(
				this.db,
				'SELECT DISTINCT actor FROM agent_sessions WHERE user_id = :viewerUserId ORDER BY actor'
			)
		).map((row) => row.actor);
	}

	async exists(id: string): Promise<boolean> {
		return !!(await one(
			this.db,
			'SELECT 1 AS found FROM agent_sessions WHERE id = :id AND user_id = :viewerUserId',
			{ id }
		));
	}

	async setSummary(id: string, summary: string | null): Promise<void> {
		await run(
			this.db,
			'UPDATE agent_sessions SET summary = :summary WHERE id = :id AND user_id = :viewerUserId',
			{
				id,
				summary
			}
		);
	}

	async find(id: string): Promise<SessionSummary | null> {
		const row = await one<SessionRow>(
			this.db,
			'SELECT * FROM agent_sessions WHERE id = :id AND user_id = :viewerUserId',
			{
				id
			}
		);
		return row ? (await this.summarize([row]))[0] : null;
	}

	/** The most recently seen session that recorded activity. */
	async latestId(filter: LatestFilter): Promise<string | null> {
		const where = [
			's.user_id = :viewerUserId',
			'EXISTS (SELECT 1 FROM activity a WHERE a.session_id = s.id)'
		];
		const params: Params = {};
		if (filter.actor) {
			where.push('s.actor = :actor');
			params.actor = filter.actor;
		}
		if (filter.projectId) {
			where.push(
				'EXISTS (SELECT 1 FROM activity a WHERE a.session_id = s.id AND a.project_id = :projectId)'
			);
			params.projectId = filter.projectId;
		}
		if (filter.excludeId) {
			where.push('s.id <> :excludeId');
			params.excludeId = filter.excludeId;
		}
		return (
			(
				await one<{ id: string }>(
					this.db,
					`SELECT s.id FROM agent_sessions s WHERE ${where.join(' AND ')}
				 ORDER BY s.last_seen_at DESC, s.id LIMIT 1`,
					params
				)
			)?.id ?? null
		);
	}

	async list(filter: SessionFilter): Promise<{ items: SessionSummary[]; total: number }> {
		const where: string[] = ['s.user_id = :viewerUserId'];
		const params: Params = {};
		if (filter.actor) {
			where.push('s.actor = :actor');
			params.actor = filter.actor;
		}
		if (!filter.includeEmpty)
			where.push('EXISTS (SELECT 1 FROM activity a WHERE a.session_id = s.id)');
		const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
		const total = (await one<{ n: number }>(
			this.db,
			`SELECT COUNT(*) AS n FROM agent_sessions s ${clause}`,
			params
		))!.n;
		const rows = await all<SessionRow>(
			this.db,
			`SELECT s.* FROM agent_sessions s ${clause}
			 ORDER BY s.started_at DESC, s.id LIMIT :limit OFFSET :offset`,
			{ ...params, limit: filter.limit, offset: filter.offset }
		);
		return { items: await this.summarize(rows), total };
	}

	private async summarize(rows: SessionRow[]): Promise<SessionSummary[]> {
		if (rows.length === 0) return [];
		const params: Params = {};
		const marks = rows.map((row, i) => {
			params[`s${i}`] = row.id;
			return `:s${i}`;
		});
		const stats = new Map(
			(
				await all<StatsRow>(
					this.db,
					`SELECT session_id,
					COUNT(*) AS activity_count,
					COUNT(*) FILTER (WHERE action = 'task.stage_changed') AS stage_changes,
					COUNT(DISTINCT CASE WHEN action = 'task.stage_changed'
						AND (data::jsonb)->>'stage' = 'deploy' AND (data::jsonb)->>'to' = 'done'
						THEN task_id END) AS tasks_done,
					COUNT(*) FILTER (WHERE action = 'task.created') AS tasks_created,
					COUNT(*) FILTER (WHERE action = 'epic.created') AS epics_created,
					COUNT(*) FILTER (WHERE action = 'spec.created') AS specs_added,
					COUNT(*) FILTER (WHERE action = 'spec.updated') AS specs_updated,
					SUM(CASE WHEN action = 'question.added'
						THEN COALESCE(((data::jsonb)->>'count')::int, 1) ELSE 0 END) AS threads_opened,
					COUNT(*) FILTER (WHERE action = 'question.replied') AS replies,
					COUNT(*) FILTER (WHERE action = 'question.answered') AS answers,
					COUNT(*) FILTER (WHERE action = 'attachment.added') AS images
				 FROM activity WHERE session_id IN (${marks.join(', ')}) AND ${projectVisible('project_id')} GROUP BY session_id`,
					params
				)
			).map((row) => [row.session_id, row])
		);
		const projects = new Map<string, SessionSummary['projects']>();
		for (const row of await all<ProjectRow>(
			this.db,
			`SELECT DISTINCT a.session_id, p.id, p.key, p.name
			 FROM activity a JOIN projects p ON p.id = a.project_id
			 WHERE a.session_id IN (${marks.join(', ')}) AND ${projectVisible('a.project_id')} ORDER BY p.key`,
			params
		)) {
			const list = projects.get(row.session_id) ?? [];
			list.push({ id: row.id, key: row.key, name: row.name });
			projects.set(row.session_id, list);
		}
		return rows.map((row) => {
			const s = stats.get(row.id);
			return {
				id: row.id,
				actor: row.actor,
				clientName: row.client_name,
				clientVersion: row.client_version,
				repo: row.repo,
				name: row.name,
				role: row.role,
				summary: row.summary,
				startedAt: row.started_at,
				lastSeenAt: row.last_seen_at,
				endedAt: row.ended_at,
				activityCount: s?.activity_count ?? 0,
				projects: projects.get(row.id) ?? [],
				recap: s
					? {
							stageChanges: s.stage_changes,
							tasksDone: s.tasks_done,
							tasksCreated: s.tasks_created,
							epicsCreated: s.epics_created,
							specsAdded: s.specs_added,
							specsUpdated: s.specs_updated,
							threadsOpened: s.threads_opened,
							replies: s.replies,
							answers: s.answers,
							images: s.images
						}
					: { ...EMPTY_RECAP }
			};
		});
	}
}
