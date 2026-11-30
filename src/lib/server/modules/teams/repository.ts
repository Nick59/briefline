import { all, one, run, type Db } from '../../db/connection.ts';

export type TeamRole = 'owner' | 'member';

export interface Team {
	id: string;
	name: string;
	isPersonal: boolean;
	role: TeamRole;
}

interface TeamRow {
	id: string;
	name: string;
	is_personal: number;
	role: TeamRole;
}

/** Teams are listed by user id and never filtered by the viewer: they decide what the viewer is. */
export class TeamRepository {
	constructor(private readonly db: Db) {}

	/** The personal team first, then the others by name. */
	async teamsOf(userId: string): Promise<Team[]> {
		return (
			await all<TeamRow>(
				this.db,
				`SELECT t.id, t.name, t.is_personal, m.role FROM team_members m JOIN teams t ON t.id = m.team_id
				 WHERE m.user_id = :userId ORDER BY t.is_personal DESC, lower(t.name), t.id`,
				{ userId }
			)
		).map((row) => ({
			id: row.id,
			name: row.name,
			isPersonal: row.is_personal !== 0,
			role: row.role
		}));
	}

	async personalTeamId(userId: string): Promise<string | undefined> {
		return (
			await one<{ id: string }>(
				this.db,
				`SELECT t.id FROM team_members m JOIN teams t ON t.id = m.team_id
				 WHERE m.user_id = :userId AND t.is_personal = 1`,
				{ userId }
			)
		)?.id;
	}

	async insert(team: { id: string; name: string; isPersonal: boolean; createdAt: string }) {
		await run(
			this.db,
			'INSERT INTO teams (id, name, is_personal, created_at) VALUES (:id, :name, :isPersonal, :createdAt)',
			{ ...team, isPersonal: team.isPersonal ? 1 : 0 }
		);
	}

	async addMember(teamId: string, userId: string, role: TeamRole, at: string) {
		await run(
			this.db,
			'INSERT INTO team_members (team_id, user_id, role, created_at) VALUES (:teamId, :userId, :role, :at)',
			{ teamId, userId, role, at }
		);
	}
}
