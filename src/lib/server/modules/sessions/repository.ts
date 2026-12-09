import type { SessionSummary } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import {
	latestSessionId,
	listSessions,
	summarize,
	type LatestFilter,
	type SessionFilter,
	type SessionRow
} from './session-queries.ts';

export type { LatestFilter, SessionFilter } from './session-queries.ts';

export interface Registration {
	repo: string;
	name: string;
	role: string | null;
}

export interface ClientInfo {
	name?: string | null;
	version?: string | null;
}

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
		return row ? (await summarize(this.db, [row]))[0] : null;
	}

	/** The most recently seen session that recorded activity. */
	async latestId(filter: LatestFilter): Promise<string | null> {
		return await latestSessionId(this.db, filter);
	}

	async list(filter: SessionFilter): Promise<{ items: SessionSummary[]; total: number }> {
		return await listSessions(this.db, filter);
	}
}
