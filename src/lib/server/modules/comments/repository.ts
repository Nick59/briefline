import type { TaskComment } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import { taskVisible } from '../../core/viewer.ts';

interface CommentRow {
	id: string;
	task_id: string;
	author_user_id: string | null;
	author_name: string | null;
	agent_label: string | null;
	author_nickname: string | null;
	source: string | null;
	author_kind: string;
	body: string;
	created_at: string;
	updated_at: string;
}

const toComment = (row: CommentRow): TaskComment => ({
	id: row.id,
	taskId: row.task_id,
	author:
		row.author_user_id && row.author_name
			? { userId: row.author_user_id, name: row.author_name }
			: null,
	agent: row.agent_label,
	authorNickname: row.author_nickname,
	source: row.source,
	authorKind:
		(['human', 'internal', 'external'] as const).find((k) => k === row.author_kind) ?? 'agent',
	body: row.body,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

const SELECT = `SELECT c.*, u.name AS author_name FROM task_comments c LEFT JOIN users u ON u.id = c.author_user_id`;

export class CommentRepository {
	constructor(private readonly db: Db) {}

	async listByTask(taskId: string): Promise<TaskComment[]> {
		return (
			await all<CommentRow>(
				this.db,
				`${SELECT} WHERE c.task_id = :taskId ORDER BY c.created_at, c.ord`,
				{ taskId }
			)
		).map(toComment);
	}

	async find(id: string): Promise<TaskComment | undefined> {
		const row = await one<CommentRow>(
			this.db,
			`${SELECT} WHERE c.id = :id AND ${taskVisible('c.task_id')}`,
			{
				id
			}
		);
		return row && toComment(row);
	}

	async insert(comment: TaskComment): Promise<void> {
		await run(
			this.db,
			`INSERT INTO task_comments (id, task_id, author_user_id, agent_label, author_nickname, source, author_kind, body, created_at, updated_at)
			 VALUES (:id, :taskId, :authorUserId, :agent, :authorNickname, :source, :authorKind, :body, :createdAt, :updatedAt)`,
			{ ...comment, authorUserId: comment.author?.userId ?? null }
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
