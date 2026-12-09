import type { SyncJobStatus } from '#lib/shared/domain/constants.ts';
import type { SyncJob } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db, type Params } from '../../db/connection.ts';
import { projectVisible } from '../../core/viewer.ts';

interface SyncJobRow {
	id: string;
	project_id: string;
	epic_id: string | null;
	task_id: string | null;
	provider: string;
	operation: string;
	payload: string;
	status: string;
	attempts: number;
	last_error: string | null;
	message: string | null;
	created_at: string;
	updated_at: string;
}

const toJob = (row: SyncJobRow): SyncJob => ({
	id: row.id,
	projectId: row.project_id,
	epicId: row.epic_id,
	taskId: row.task_id,
	provider: row.provider,
	operation: row.operation,
	payload: fromJson<Record<string, unknown>>(row.payload, {}),
	status: row.status as SyncJobStatus,
	attempts: row.attempts,
	lastError: row.last_error,
	message: row.message,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

export interface SyncJobFilter {
	projectId?: string;
	epicId?: string;
	status?: SyncJobStatus;
	limit?: number;
}

export class SyncJobRepository {
	constructor(private readonly db: Db) {}

	async insert(job: SyncJob): Promise<void> {
		await run(
			this.db,
			`INSERT INTO sync_jobs (id, project_id, epic_id, task_id, provider, operation, payload, status, attempts, last_error, message,
			 created_at, updated_at) VALUES (:id, :projectId, :epicId, :taskId, :provider, :operation, :payload, :status,
			 :attempts, :lastError, :message, :createdAt, :updatedAt)`,
			{
				id: job.id,
				projectId: job.projectId,
				epicId: job.epicId,
				taskId: job.taskId,
				provider: job.provider,
				operation: job.operation,
				payload: toJson(job.payload) ?? '{}',
				status: job.status,
				attempts: job.attempts,
				lastError: job.lastError,
				message: job.message,
				createdAt: job.createdAt,
				updatedAt: job.updatedAt
			}
		);
	}

	async update(job: SyncJob): Promise<void> {
		await run(
			this.db,
			`UPDATE sync_jobs SET status = :status, attempts = :attempts, last_error = :lastError, message = :message, updated_at = :updatedAt
			 WHERE id = :id`,
			{
				id: job.id,
				status: job.status,
				attempts: job.attempts,
				lastError: job.lastError,
				message: job.message,
				updatedAt: job.updatedAt
			}
		);
	}

	async find(id: string): Promise<SyncJob | undefined> {
		const row = await one<SyncJobRow>(
			this.db,
			`SELECT * FROM sync_jobs WHERE id = :id AND ${projectVisible('project_id')}`,
			{ id }
		);
		return row && toJob(row);
	}

	async list(filter: SyncJobFilter): Promise<SyncJob[]> {
		const where: string[] = [projectVisible('project_id')];
		const params: Params = { limit: Math.min(filter.limit ?? 50, 500) };
		for (const [column, key] of [
			['project_id', 'projectId'],
			['epic_id', 'epicId'],
			['status', 'status']
		] as const) {
			const value = filter[key];
			if (value) {
				where.push(`${column} = :${key}`);
				params[key] = value;
			}
		}
		const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
		return (
			await all<SyncJobRow>(
				this.db,
				`SELECT * FROM sync_jobs ${clause} ORDER BY created_at DESC, ord DESC LIMIT :limit`,
				params
			)
		).map(toJob);
	}
}
