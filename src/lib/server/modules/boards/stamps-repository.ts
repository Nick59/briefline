import type { StampColor } from '#lib/shared/domain/constants.ts';
import { all, run, type Db } from '../../db/connection.ts';

export class StampsRepository {
	constructor(private readonly db: Db) {}

	async list(userId: string): Promise<{ label: string; color: StampColor }[]> {
		return all<{ label: string; color: StampColor }>(
			this.db,
			'SELECT label, color FROM board_stamps WHERE user_id = :userId ORDER BY created_at, id',
			{ userId }
		);
	}

	async insert(
		id: string,
		userId: string,
		label: string,
		color: StampColor,
		at: string
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO board_stamps (id, user_id, label, color, created_at)
			 VALUES (:id, :userId, :label, :color, :at) ON CONFLICT DO NOTHING`,
			{ id, userId, label, color, at }
		);
	}

	async delete(userId: string, label: string, color: StampColor): Promise<void> {
		await run(
			this.db,
			'DELETE FROM board_stamps WHERE user_id = :userId AND label = :label AND color = :color',
			{ userId, label, color }
		);
	}
}
