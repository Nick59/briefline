import { all, run, type Db } from '../../db/connection.ts';

interface View {
	x: number;
	y: number;
	zoom: number;
}

export class ViewsRepository {
	constructor(private readonly db: Db) {}

	/** Views by team id; the personal board is keyed 'personal'. */
	async list(userId: string): Promise<Record<string, View>> {
		const rows = await all<View & { team_id: string | null }>(
			this.db,
			'SELECT team_id, x, y, zoom FROM board_views WHERE user_id = :userId',
			{ userId }
		);
		return Object.fromEntries(
			rows.map(({ team_id, x, y, zoom }) => [team_id ?? 'personal', { x, y, zoom }])
		);
	}

	async upsert(
		id: string,
		userId: string,
		teamId: string | null,
		view: View,
		at: string
	): Promise<void> {
		const target = teamId
			? '(user_id, team_id) WHERE team_id IS NOT NULL'
			: '(user_id) WHERE team_id IS NULL';
		await run(
			this.db,
			`INSERT INTO board_views (id, user_id, team_id, x, y, zoom, updated_at)
			 VALUES (:id, :userId, :teamId, :x, :y, :zoom, :at)
			 ON CONFLICT ${target} DO UPDATE SET x = :x, y = :y, zoom = :zoom, updated_at = :at`,
			{ id, userId, teamId, ...view, at }
		);
	}
}
