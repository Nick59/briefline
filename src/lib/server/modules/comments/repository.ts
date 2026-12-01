import type { TaskComment } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import { taskVisible } from '../../core/viewer.ts';

interface CommentRow {
	id: string;
	task_id: string;
	author: string | null;
	source: string | null;
	author_kind: string;
	body: string;
	created_at: string;
	updated_at: string;
}

const toComment = (row: CommentRow): TaskComment => ({
	id: row.id,
	taskId: row.task_id,
	author: row.author,
	source: row.source,
	authorKind:
		row.author_kind === 'human' || row.author_kind === 'internal' ? row.author_kind : 'agent',
	body: row.body,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

export class CommentRepository {
	constructor(private readonly db: Db) {}

	async listByTask(taskId: string): Promise<TaskComment[]> {
		return (
			await all<CommentRow>(
				this.db,
				'SELECT * FROM task_comments WHERE task_id = :taskId ORDER BY created_at, ord',
				{ taskId }
			)
		).map(toComment);
	}

	async find(id: string): Promise<TaskComment | undefined> {
		const row = await one<CommentRow>(
			this.db,
			`SELECT * FROM task_comments WHERE id = :id AND ${taskVisible('task_id')}`,
			{
				id
			}
		);
		return row && toComment(row);
	}

	async insert(comment: TaskComment): Promise<void> {
		await run(
			this.db,
			`INSERT INTO task_comments (id, task_id, author, source, author_kind, body, created_at, updated_at)
			 VALUES (:id, :taskId, :author, :source, :authorKind, :body, :createdAt, :updatedAt)`,
			{ ...comment }
		);
	}

	async updateBody(id: string, body: string, updatedAt: string): Promise<void> {
		await run(
			this.db,
			'UPDATE task_comments SET body = :body, updated_at = :updatedAt WHERE id = :id',
			{
				id,
				body,
				updatedAt
			}
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM task_comments WHERE id = :id', { id });
	}
}
