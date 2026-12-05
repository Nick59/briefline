import type { AgentPresence } from '#lib/shared/domain/presence.ts';
import { all, run, type Db } from '../../db/connection.ts';

interface PresenceRow {
	user_id: string;
	actor: string;
	last_seen_at: string;
	transport: string;
}

export class PresenceRepository {
	constructor(private readonly db: Db) {}

	/** Every user's entries: only the service, which keeps them apart, reads this. */
	async list(): Promise<(AgentPresence & { userId: string })[]> {
		return (await all<PresenceRow>(this.db, 'SELECT * FROM agent_presence')).map((row) => ({
			userId: row.user_id,
			actor: row.actor,
			lastSeenAt: row.last_seen_at,
			transport: row.transport as AgentPresence['transport']
		}));
	}

	async save(userId: string, entry: AgentPresence): Promise<void> {
		await run(
			this.db,
			`INSERT INTO agent_presence (user_id, actor, last_seen_at, transport) VALUES (:userId, :actor, :at, :transport)
			 ON CONFLICT(user_id, actor) DO UPDATE SET last_seen_at = :at, transport = :transport`,
			{ userId, actor: entry.actor, at: entry.lastSeenAt, transport: entry.transport }
		);
	}
}
