import type { SessionRecap, SessionSummary } from '#lib/shared/domain/types.ts';
import { all, one, type Db, type Params } from '../../db/connection.ts';
import { projectVisible } from '../../core/viewer.ts';

export interface SessionRow {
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
	team_slug: string;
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

/** The most recently seen session that recorded activity. */
export async function latestSessionId(db: Db, filter: LatestFilter): Promise<string | null> {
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
				db,
				`SELECT s.id FROM agent_sessions s WHERE ${where.join(' AND ')}
			 ORDER BY s.last_seen_at DESC, s.id LIMIT 1`,
				params
			)
		)?.id ?? null
	);
}

export async function listSessions(
	db: Db,
	filter: SessionFilter
): Promise<{ items: SessionSummary[]; total: number }> {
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
		db,
		`SELECT COUNT(*) AS n FROM agent_sessions s ${clause}`,
		params
	))!.n;
	const rows = await all<SessionRow>(
		db,
		`SELECT s.* FROM agent_sessions s ${clause}
		 ORDER BY s.started_at DESC, s.id LIMIT :limit OFFSET :offset`,
		{ ...params, limit: filter.limit, offset: filter.offset }
	);
	return { items: await summarize(db, rows), total };
}

export async function summarize(db: Db, rows: SessionRow[]): Promise<SessionSummary[]> {
	if (rows.length === 0) return [];
	const params: Params = {};
	const marks = rows.map((row, i) => {
		params[`s${i}`] = row.id;
		return `:s${i}`;
	});
	const stats = new Map(
		(
			await all<StatsRow>(
				db,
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
		db,
		`SELECT DISTINCT a.session_id, p.id, p.key, p.name, team.slug AS team_slug
		 FROM activity a JOIN projects p ON p.id = a.project_id JOIN teams team ON team.id = p.team_id
		 WHERE a.session_id IN (${marks.join(', ')}) AND ${projectVisible('a.project_id')} ORDER BY p.key, team.slug`,
		params
	)) {
		const list = projects.get(row.session_id) ?? [];
		list.push({ id: row.id, key: row.key, name: row.name, teamSlug: row.team_slug });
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
