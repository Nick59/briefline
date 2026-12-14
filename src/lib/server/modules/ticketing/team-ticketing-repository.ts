import type { StatusMapping, TeamTicketing } from '#lib/shared/domain/types.ts';
import { fromJson, one, run, toJson, type Db } from '../../db/connection.ts';
import { inTeams } from '../../core/viewer.ts';

interface TeamTicketingRow {
	connection_id: string;
	provider: string;
	target: string;
	status_mapping: string;
	auto_sync: number;
	auto_pull: number;
	pull_minutes: number;
}

const toTeamTicketing = (row: TeamTicketingRow): TeamTicketing => ({
	connectionId: row.connection_id,
	provider: row.provider,
	target: fromJson<Record<string, string>>(row.target, {}),
	statusMapping: fromJson<StatusMapping>(row.status_mapping, {}),
	autoSync: row.auto_sync !== 0,
	autoPull: row.auto_pull !== 0,
	pullMinutes: row.pull_minutes === 5 ? 5 : 10
});

export class TeamTicketingRepository {
	constructor(private readonly db: Db) {}

	async find(teamId: string, lock = false): Promise<TeamTicketing | undefined> {
		const row = await one<TeamTicketingRow>(
			this.db,
			`SELECT t.*, c.provider FROM team_ticketing t JOIN ticketing_connections c ON c.id = t.connection_id
			 WHERE t.team_id = :teamId AND ${inTeams('t.team_id')}${lock ? ' FOR UPDATE OF t' : ''}`,
			{ teamId }
		);
		return row && toTeamTicketing(row);
	}

	async upsert(teamId: string, config: TeamTicketing, timestamp: string): Promise<void> {
		await run(
			this.db,
			`INSERT INTO team_ticketing (team_id, connection_id, target, status_mapping, auto_sync, auto_pull, pull_minutes, created_at, updated_at)
			 VALUES (:teamId, :connectionId, :target, :statusMapping, :autoSync, :autoPull, :pullMinutes, :timestamp, :timestamp)
			 ON CONFLICT (team_id) DO UPDATE SET connection_id = :connectionId, target = :target, status_mapping = :statusMapping,
			 auto_sync = :autoSync, auto_pull = :autoPull, pull_minutes = :pullMinutes, updated_at = :timestamp`,
			{
				teamId,
				connectionId: config.connectionId,
				target: toJson(config.target) ?? '{}',
				statusMapping: toJson(config.statusMapping) ?? '{}',
				autoSync: config.autoSync ? 1 : 0,
				autoPull: config.autoPull ? 1 : 0,
				pullMinutes: config.pullMinutes,
				timestamp
			}
		);
	}

	async delete(teamId: string): Promise<void> {
		await run(this.db, 'DELETE FROM team_ticketing WHERE team_id = :teamId', { teamId });
	}

	async usesConnection(connectionId: string): Promise<boolean> {
		return (
			(await one(this.db, 'SELECT 1 FROM team_ticketing WHERE connection_id = :connectionId', {
				connectionId
			})) !== undefined
		);
	}
}
