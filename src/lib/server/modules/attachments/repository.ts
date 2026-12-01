import { authorName, authorParams, toAuthor } from '../../core/author.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import type { Author } from '#lib/shared/domain/types.ts';
import { projectVisible } from '../../core/viewer.ts';

export interface Attachment {
	id: string;
	projectId: string;
	taskId: string | null;
	specId: string | null;
	filename: string;
	mime: string;
	size: number;
	sha256: string;
	uploadedBy: Author;
	createdAt: string;
}

interface AttachmentRow {
	id: string;
	project_id: string;
	task_id: string | null;
	spec_id: string | null;
	filename: string;
	mime: string;
	size: number;
	sha256: string;
	uploaded_by_user_id: string | null;
	uploaded_by_agent: string | null;
	uploaded_by_name: string | null;
	created_at: string;
}

const toAttachment = (row: AttachmentRow): Attachment => ({
	id: row.id,
	projectId: row.project_id,
	taskId: row.task_id,
	specId: row.spec_id,
	filename: row.filename,
	mime: row.mime,
	size: row.size,
	sha256: row.sha256,
	uploadedBy: toAuthor(row, 'uploaded_by')!,
	createdAt: row.created_at
});

const SELECT = `SELECT *, ${authorName('uploaded_by')} FROM attachments`;

export class AttachmentRepository {
	constructor(private readonly db: Db) {}

	async find(id: string): Promise<Attachment | undefined> {
		const row = await one<AttachmentRow>(
			this.db,
			`${SELECT} WHERE id = :id AND ${projectVisible('project_id')}`,
			{
				id
			}
		);
		return row && toAttachment(row);
	}

	async listByProject(projectId: string): Promise<Attachment[]> {
		return (
			await all<AttachmentRow>(
				this.db,
				`${SELECT} WHERE project_id = :projectId AND task_id IS NULL AND spec_id IS NULL ORDER BY created_at, ord`,
				{ projectId }
			)
		).map(toAttachment);
	}

	async listByTask(taskId: string): Promise<Attachment[]> {
		return (
			await all<AttachmentRow>(
				this.db,
				`${SELECT} WHERE task_id = :taskId ORDER BY created_at, ord`,
				{ taskId }
			)
		).map(toAttachment);
	}

	async listBySpec(specId: string): Promise<Attachment[]> {
		return (
			await all<AttachmentRow>(
				this.db,
				`${SELECT} WHERE spec_id = :specId ORDER BY created_at, ord`,
				{ specId }
			)
		).map(toAttachment);
	}

	async allIds(): Promise<Set<string>> {
		return new Set(
			(await all<{ id: string }>(this.db, 'SELECT id FROM attachments')).map((r) => r.id)
		);
	}

	async insert(attachment: Attachment): Promise<void> {
		await run(
			this.db,
			`INSERT INTO attachments (id, project_id, task_id, spec_id, filename, mime, size, sha256, uploaded_by_user_id, uploaded_by_agent, created_at)
			 VALUES (:id, :projectId, :taskId, :specId, :filename, :mime, :size, :sha256, :uploadedByUserId, :uploadedByAgent, :createdAt)`,
			{ ...attachment, ...authorParams('uploaded_by', attachment.uploadedBy) }
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM attachments WHERE id = :id', { id });
	}
}
