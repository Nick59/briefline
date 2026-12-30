import type { TaskReminder } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import { taskVisible } from '../../core/viewer.ts';

interface Row {
	task_id: string;
	remind_at: string;
	task_key: string;
	task_title: string;
	epic_key: string;
	project_key: string;
	team_slug: string;
}

// The join reads Planning tables; it never writes them.
const SELECT = `SELECT r.task_id, r.remind_at, t.key AS task_key, t.title AS task_title,
	e.key AS epic_key, p.key AS project_key, team.slug AS team_slug
	FROM task_reminders r
	JOIN tasks t ON t.id = r.task_id
	JOIN epics e ON e.id = t.epic_id
	JOIN projects p ON p.id = e.project_id
	JOIN teams team ON team.id = p.team_id`;

const toReminder = (row: Row): TaskReminder => ({
	taskId: row.task_id,
	remindAt: row.remind_at,
	task: {
		key: row.task_key,
		title: row.task_title,
		epicKey: row.epic_key,
		projectKey: row.project_key,
		teamSlug: row.team_slug
	}
});

export class ReminderRepository {
	constructor(private readonly db: Db) {}

	async upsert(
		id: string,
		userId: string,
		taskId: string,
		remindAt: string,
		at: string
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO task_reminders (id, user_id, task_id, remind_at, created_at)
			 VALUES (:id, :userId, :taskId, :remindAt, :at)
			 ON CONFLICT (user_id, task_id) DO UPDATE SET remind_at = EXCLUDED.remind_at`,
			{ id, userId, taskId, remindAt, at }
		);
	}

	async delete(userId: string, taskId: string): Promise<void> {
		await run(this.db, 'DELETE FROM task_reminders WHERE user_id = :userId AND task_id = :taskId', {
			userId,
			taskId
		});
	}

	async forTask(userId: string, taskId: string): Promise<TaskReminder | null> {
		const row = await one<Row>(
			this.db,
			`${SELECT} WHERE r.user_id = :userId AND r.task_id = :taskId AND ${taskVisible('r.task_id')}`,
			{ userId, taskId }
		);
		return row ? toReminder(row) : null;
	}

	async listForUser(userId: string): Promise<TaskReminder[]> {
		const rows = await all<Row>(
			this.db,
			`${SELECT} WHERE r.user_id = :userId AND ${taskVisible('r.task_id')}
			 ORDER BY r.remind_at, r.id`,
			{ userId }
		);
		return rows.map(toReminder);
	}
}
