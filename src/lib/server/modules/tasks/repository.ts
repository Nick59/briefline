import { authorName, authorParams, toAuthor } from '../../core/author.ts';
import type { Priority, WorkStatus } from '#lib/shared/domain/constants.ts';
import type { ExternalRef, Task } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';
import { epicVisible, inTeams } from '../../core/viewer.ts';

import { referenceParams, uniqueReference } from '../planning/reference-queries.ts';

interface TaskRow {
	id: string;
	epic_id: string;
	key: string;
	title: string;
	description: string;
	summary: string;
	priority: string;
	assignee: string | null;
	dev_status: string;
	test_status: string;
	deploy_status: string;
	external_ref: string | null;
	position: number;
	comment_count: number;
	cancelled_at: string | null;
	blocked_at: string | null;
	blocked_by_user_id: string | null;
	blocked_by_agent: string | null;
	blocked_by_name: string | null;
	block_reason: string | null;
	created_at: string;
	updated_at: string;
}

const toTask = (row: TaskRow): Task => ({
	id: row.id,
	epicId: row.epic_id,
	key: row.key,
	title: row.title,
	description: row.description,
	summary: row.summary,
	priority: row.priority as Priority,
	assignee: row.assignee,
	stages: {
		dev: row.dev_status as WorkStatus,
		test: row.test_status as WorkStatus,
		deploy: row.deploy_status as WorkStatus
	},
	externalRef: fromJson<ExternalRef | null>(row.external_ref, null),
	position: row.position,
	commentCount: row.comment_count,
	cancelledAt: row.cancelled_at,
	blockedAt: row.blocked_at,
	blockedBy: toAuthor(row, 'blocked_by'),
	blockReason: row.block_reason,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

const SELECT_TASK = `SELECT t.*, (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = t.id) AS comment_count,
	${authorName('blocked_by')} FROM tasks t`;

export class TaskRepository {
	constructor(private readonly db: Db) {}

	async listByEpic(epicId: string): Promise<Task[]> {
		return (
			await all<TaskRow>(
				this.db,
				`${SELECT_TASK} WHERE t.epic_id = :epicId ORDER BY t.position, t.created_at, t.id`,
				{
					epicId
				}
			)
		).map(toTask);
	}

	async listByProject(projectId: string): Promise<Task[]> {
		return (
			await all<TaskRow>(
				this.db,
				`${SELECT_TASK} JOIN epics e ON e.id = t.epic_id WHERE e.project_id = :projectId ORDER BY t.created_at, t.id`,
				{ projectId }
			)
		).map(toTask);
	}

	async find(idOrKey: string, lock: boolean = false): Promise<Task | undefined> {
		return uniqueReference(await this.#findMatching(idOrKey, false, lock), idOrKey);
	}

	async findByKey(key: string): Promise<Task[]> {
		return await this.#findMatching(key, true, false);
	}

	async #findMatching(value: string, keysOnly: boolean, lock: boolean): Promise<Task[]> {
		return (
			await all<TaskRow>(
				this.db,
				`${SELECT_TASK} JOIN epics e ON e.id = t.epic_id JOIN projects p ON p.id = e.project_id JOIN teams tm ON tm.id = p.team_id
				 WHERE (t.id = :id OR (t.key = :key AND (:slug::text IS NULL OR tm.slug = :slug)))
				   AND ${inTeams('p.team_id')}
				 ORDER BY t.id LIMIT :limit${lock ? ' FOR UPDATE OF t' : ''}`,
				{ ...referenceParams(value, keysOnly), limit: keysOnly ? null : 2 }
			)
		).map(toTask);
	}

	async findByExternalKey(keys: string[]): Promise<Task[]> {
		if (keys.length === 0) return [];
		const marks = keys.map((_, i) => `lower(:k${i})`).join(', ');
		const params = Object.fromEntries(keys.map((key, i) => [`k${i}`, key]));
		return (
			await all<TaskRow>(
				this.db,
				`${SELECT_TASK} WHERE lower((t.external_ref::jsonb)->>'key') IN (${marks}) AND ${epicVisible('t.epic_id')} ORDER BY t.key`,
				params
			)
		).map(toTask);
	}

	/** Key prefix matches rank before title matches. `text` must already have LIKE wildcards escaped. */
	async searchByText(text: string, limit: number): Promise<Task[]> {
		return (
			await all<TaskRow>(
				this.db,
				`${SELECT_TASK}
			 WHERE (t.key ILIKE :prefix ESCAPE '\\' OR t.title ILIKE :contains ESCAPE '\\') AND ${epicVisible('t.epic_id')}
			 ORDER BY CASE WHEN t.key ILIKE :prefix ESCAPE '\\' THEN 0 ELSE 1 END, t.updated_at DESC, t.key
			 LIMIT :limit`,
				{ prefix: `${text}%`, contains: `%${text}%`, limit }
			)
		).map(toTask);
	}

	async nextPosition(epicId: string): Promise<number> {
		const row = await one<{ next: number }>(
			this.db,
			'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM tasks WHERE epic_id = :epicId',
			{
				epicId
			}
		);
		return row?.next ?? 0;
	}

	async insert(task: Task): Promise<void> {
		await run(
			this.db,
			`INSERT INTO tasks (id, epic_id, key, title, description, summary, priority, assignee, dev_status,
			 test_status, deploy_status, external_ref, position, cancelled_at, blocked_at, blocked_by_user_id, blocked_by_agent, block_reason, created_at, updated_at)
			 VALUES (:id, :epicId, :key, :title, :description, :summary, :priority, :assignee, :dev, :test,
			 :deploy, :externalRef, :position, :cancelledAt, :blockedAt, :blockedByUserId, :blockedByAgent, :blockReason, :createdAt, :updatedAt)`,
			{ ...this.#params(task), epicId: task.epicId, key: task.key, createdAt: task.createdAt }
		);
	}

	async update(task: Task): Promise<void> {
		await run(
			this.db,
			`UPDATE tasks SET epic_id = :epicId, title = :title, description = :description, summary = :summary,
			 priority = :priority, assignee = :assignee, dev_status = :dev, test_status = :test, deploy_status = :deploy,
			 external_ref = :externalRef, position = :position, cancelled_at = :cancelledAt, blocked_at = :blockedAt,
			 blocked_by_user_id = :blockedByUserId, blocked_by_agent = :blockedByAgent, block_reason = :blockReason, updated_at = :updatedAt WHERE id = :id`,
			this.#params(task)
		);
	}

	async setPosition(id: string, position: number): Promise<void> {
		await run(this.db, 'UPDATE tasks SET position = :position WHERE id = :id', { id, position });
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM tasks WHERE id = :id', { id });
	}

	#params(task: Task) {
		return {
			id: task.id,
			epicId: task.epicId,
			title: task.title,
			description: task.description,
			summary: task.summary,
			priority: task.priority,
			assignee: task.assignee,
			dev: task.stages.dev,
			test: task.stages.test,
			deploy: task.stages.deploy,
			externalRef: toJson(task.externalRef),
			position: task.position,
			cancelledAt: task.cancelledAt,
			blockedAt: task.blockedAt,
			...authorParams('blocked_by', task.blockedBy),
			blockReason: task.blockReason,
			updatedAt: task.updatedAt
		};
	}
}
