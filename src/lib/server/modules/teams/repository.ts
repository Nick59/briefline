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
	slug: string;
	role: TeamRole;
}

/** Teams are listed by user id and never filtered by the viewer: they decide what the viewer is. */
export class TeamRepository {
	constructor(private readonly db: Db) {}

	/** Owned teams first, then the oldest: the first entry is the user's default team. */
	async teamsOf(userId: string): Promise<Team[]> {
		return await all<Team>(
			this.db,
			`SELECT t.id, t.name, t.slug, m.role FROM team_members m JOIN teams t ON t.id = m.team_id
			 WHERE m.user_id = :userId ORDER BY (m.role = 'owner') DESC, t.created_at, t.id`,
			{ userId }
		);
	}

	async insert(team: { id: string; name: string; createdAt: string }): Promise<string> {
		const base =
			team.name
				.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, '') || 'team';
		const fallback = `${base}-${team.id.slice(0, 8)}`;
		for (let suffix = 0; ; suffix++) {
			const slug = suffix === 0 ? base : suffix === 1 ? fallback : `${fallback}-${suffix}`;
			const { changes } = await run(
				this.db,
				`INSERT INTO teams (id, name, slug, created_at) VALUES (:id, :name, :slug, :createdAt)
				 ON CONFLICT (slug) DO NOTHING`,
				{ ...team, slug }
			);
			if (changes > 0) return slug;
		}
	}

	async addMember(teamId: string, userId: string, role: TeamRole, at: string) {
		await run(
			this.db,
			'INSERT INTO team_members (team_id, user_id, role, created_at) VALUES (:teamId, :userId, :role, :at)',
			{ teamId, userId, role, at }
		);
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
