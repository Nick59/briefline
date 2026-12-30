import { authorName, authorParams, toAuthor } from '../../core/author.ts';
import type { Epic, ExternalRef } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';
import { inTeams, projectVisible } from '../../core/viewer.ts';

import { referenceParams, uniqueReference } from '../planning/reference-queries.ts';

interface EpicRow {
	specs_approved_by_user_id: string | null;
	specs_approved_by_agent: string | null;
	specs_approved_by_source: string | null;
	specs_approved_by_name: string | null;
	specs_approved_at: string | null;
	archived_at: string | null;
	id: string;
	project_id: string;
	key: string;
	title: string;
	summary: string;
	external_ref: string | null;
	target_date: string | null;
	position: number;
	created_at: string;
	updated_at: string;
}

const toEpic = (row: EpicRow): Epic => ({
	id: row.id,
	specsApprovedAt: row.specs_approved_at,
	specsApprovedBy: toAuthor(row, 'specs_approved_by'),
	archivedAt: row.archived_at,
	projectId: row.project_id,
	key: row.key,
	title: row.title,
	summary: row.summary,
	externalRef: fromJson<ExternalRef | null>(row.external_ref, null),
	targetDate: row.target_date,
	position: row.position,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

const SELECT = `SELECT e.*, ${authorName('specs_approved_by')} FROM epics e`;

export class EpicRepository {
	constructor(private readonly db: Db) {}

	async listByProject(projectId: string): Promise<Epic[]> {
		return (
			await all<EpicRow>(
				this.db,
				`${SELECT} WHERE project_id = :projectId ORDER BY position, created_at, id`,
				{ projectId }
			)
		).map(toEpic);
	}

	async nextPosition(projectId: string): Promise<number> {
		return (await one<{ next: number }>(
			this.db,
			'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM epics WHERE project_id = :projectId',
			{ projectId }
		))!.next;
	}

	async setPosition(id: string, position: number): Promise<void> {
		await run(this.db, 'UPDATE epics SET position = :position WHERE id = :id', { id, position });
	}

	async find(idOrKey: string, lock: boolean | 'share' = false): Promise<Epic | undefined> {
		return uniqueReference(await this.#findMatching(idOrKey, false, lock), idOrKey);
	}

	async findByKey(key: string): Promise<Epic[]> {
		return await this.#findMatching(key, true, false);
	}

	async #findMatching(value: string, keysOnly: boolean, lock: boolean | 'share'): Promise<Epic[]> {
		return (
			await all<EpicRow>(
				this.db,
				`${SELECT} JOIN projects p ON p.id = e.project_id JOIN teams tm ON tm.id = p.team_id
				 WHERE (e.id = :id OR (e.key = :key AND (:slug::text IS NULL OR tm.slug = :slug)))
				   AND ${inTeams('p.team_id')}
				 ORDER BY e.id LIMIT :limit${lock === 'share' ? ' FOR SHARE OF e' : lock ? ' FOR UPDATE OF e' : ''}`,
				{ ...referenceParams(value, keysOnly), limit: keysOnly ? null : 2 }
			)
		).map(toEpic);
	}

	async findByExternalKey(keys: string[]): Promise<Epic[]> {
		if (keys.length === 0) return [];
		const marks = keys.map((_, i) => `lower(:k${i})`).join(', ');
		const params = Object.fromEntries(keys.map((key, i) => [`k${i}`, key]));
		return (
			await all<EpicRow>(
				this.db,
				`${SELECT} WHERE lower((external_ref::jsonb)->>'key') IN (${marks}) AND ${projectVisible('project_id')} ORDER BY key`,
				params
			)
		).map(toEpic);
	}

	async insert(epic: Epic): Promise<void> {
		await run(
			this.db,
			`INSERT INTO epics (id, project_id, key, title, summary, external_ref, target_date, position, created_at, updated_at, specs_approved_at, specs_approved_by_user_id, specs_approved_by_agent, specs_approved_by_source, archived_at)
			 VALUES (:id, :projectId, :key, :title, :summary, :externalRef, :targetDate, :position, :createdAt, :updatedAt, :specsApprovedAt, :specsApprovedByUserId, :specsApprovedByAgent, :specsApprovedBySource, :archivedAt)`,
			{
				...this.#params(epic),
				projectId: epic.projectId,
				key: epic.key,
				position: epic.position,
				createdAt: epic.createdAt
			}
		);
	}

	async update(epic: Epic): Promise<void> {
		await run(
			this.db,
			`UPDATE epics SET title = :title, summary = :summary, external_ref = :externalRef, target_date = :targetDate,
			 specs_approved_at = :specsApprovedAt, specs_approved_by_user_id = :specsApprovedByUserId, specs_approved_by_agent = :specsApprovedByAgent,
			 specs_approved_by_source = :specsApprovedBySource, archived_at = :archivedAt, updated_at = :updatedAt WHERE id = :id`,
			this.#params(epic)
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM epics WHERE id = :id', { id });
	}

	#params(epic: Epic) {
		return {
			id: epic.id,
			specsApprovedAt: epic.specsApprovedAt,
			...authorParams('specs_approved_by', epic.specsApprovedBy),
			archivedAt: epic.archivedAt,
			title: epic.title,
			summary: epic.summary,
			externalRef: toJson(epic.externalRef),
			targetDate: epic.targetDate,
			updatedAt: epic.updatedAt
		};
	}
}
