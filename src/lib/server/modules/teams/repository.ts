import { all, one, run, type Db } from '../../db/connection.ts';

export type TeamRole = 'owner' | 'member';

export interface TeamMember {
	userId: string;
	name: string;
	role: TeamRole;
	joinedAt: string;
}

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

	async find(
		teamId: string
	): Promise<{ id: string; name: string; isPersonal: boolean } | undefined> {
		const row = await one<{ id: string; name: string; is_personal: number }>(
			this.db,
			'SELECT id, name, is_personal FROM teams WHERE id = :teamId',
			{ teamId }
		);
		return row && { id: row.id, name: row.name, isPersonal: row.is_personal !== 0 };
	}

	async roleOf(teamId: string, userId: string): Promise<TeamRole | undefined> {
		return (
			await one<{ role: TeamRole }>(
				this.db,
				'SELECT role FROM team_members WHERE team_id = :teamId AND user_id = :userId',
				{ teamId, userId }
			)
		)?.role;
	}

	async memberCounts(teamIds: string[]): Promise<Map<string, number>> {
		const rows = await all<{ team_id: string; n: number }>(
			this.db,
			`SELECT team_id, COUNT(*) AS n FROM team_members WHERE team_id = ANY(:teamIds::text[]) GROUP BY team_id`,
			{ teamIds }
		);
		return new Map(rows.map((r) => [r.team_id, r.n]));
	}

	async members(teamId: string): Promise<TeamMember[]> {
		return (
			await all<{ user_id: string; name: string; role: TeamRole; created_at: string }>(
				this.db,
				`SELECT m.user_id, u.name, m.role, m.created_at FROM team_members m JOIN users u ON u.id = m.user_id
				 WHERE m.team_id = :teamId ORDER BY (m.role = 'owner') DESC, lower(u.name), m.user_id`,
				{ teamId }
			)
		).map((r) => ({ userId: r.user_id, name: r.name, role: r.role, joinedAt: r.created_at }));
	}

	/** Returns whether the row was new, so a second join by the same user changes nothing. */
	async addMemberIfAbsent(teamId: string, userId: string, at: string): Promise<boolean> {
		const { changes } = await run(
			this.db,
			`INSERT INTO team_members (team_id, user_id, role, created_at) VALUES (:teamId, :userId, 'member', :at)
			 ON CONFLICT DO NOTHING`,
			{ teamId, userId, at }
		);
		return changes > 0;
	}

	async removeMember(teamId: string, userId: string): Promise<void> {
		await run(this.db, 'DELETE FROM team_members WHERE team_id = :teamId AND user_id = :userId', {
			teamId,
			userId
		});
	}

	async setRole(teamId: string, userId: string, role: TeamRole): Promise<void> {
		await run(
			this.db,
			'UPDATE team_members SET role = :role WHERE team_id = :teamId AND user_id = :userId',
			{ teamId, userId, role }
		);
	}

	async rename(teamId: string, name: string): Promise<void> {
		await run(this.db, 'UPDATE teams SET name = :name WHERE id = :teamId', { teamId, name });
	}

	/** Takes the team row for the rest of the transaction, so concurrent membership changes line up. */
	async lock(teamId: string): Promise<boolean> {
		return (
			(await one(this.db, 'SELECT 1 FROM teams WHERE id = :teamId FOR UPDATE', { teamId })) !==
			undefined
		);
	}

	async delete(teamId: string): Promise<void> {
		await run(this.db, 'DELETE FROM teams WHERE id = :teamId', { teamId });
	}

	async countProjects(teamId: string): Promise<number> {
		return (await one<{ n: number }>(
			this.db,
			'SELECT COUNT(*) AS n FROM projects WHERE team_id = :teamId',
			{ teamId }
		))!.n;
	}

	async countConnections(teamId: string): Promise<number> {
		return (await one<{ n: number }>(
			this.db,
			'SELECT COUNT(*) AS n FROM ticketing_connections WHERE team_id = :teamId',
			{ teamId }
		))!.n;
	}
}
