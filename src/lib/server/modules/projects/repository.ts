import { ConflictError } from '../../core/errors.ts';
import type { Project, StatusMapping } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, type Db } from '../../db/connection.ts';
import { inTeams } from '../../core/viewer.ts';

import { referenceParams, uniqueReference } from '../planning/reference-queries.ts';

interface ProjectRow {
	id: string;
	team_id: string;
	team_slug: string;
	key: string;
	name: string;
	description: string;
	ticketing_connection_id: string | null;
	ticketing_provider: string | null;
	ticketing_target: string | null;
	status_mapping: string | null;
	position: number;
	ticketing_auto_sync: number | null;
	ticketing_auto_pull: number | null;
	ticketing_pull_minutes: number | null;
	created_at: string;
	updated_at: string;
}

const toProject = (row: ProjectRow): Project => ({
	id: row.id,
	teamId: row.team_id,
	teamSlug: row.team_slug,
	key: row.key,
	name: row.name,
	description: row.description,
	ticketing: {
		connectionId: row.ticketing_connection_id,
		provider: row.ticketing_provider,
		target: fromJson<Record<string, string>>(row.ticketing_target, {}),
		statusMapping: fromJson<StatusMapping>(row.status_mapping, {}),
		autoSync: row.ticketing_auto_sync !== 0,
		autoPull: row.ticketing_auto_pull === 1,
		pullMinutes: row.ticketing_pull_minutes === 5 ? 5 : 10
	},
	position: row.position,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

/** Read-only join: the ticketing of a project is the one of its team. */
const SELECT = `SELECT p.*, tm.slug AS team_slug, t.connection_id AS ticketing_connection_id, c.provider AS ticketing_provider,
	t.target AS ticketing_target, t.status_mapping, t.auto_sync AS ticketing_auto_sync,
	t.auto_pull AS ticketing_auto_pull, t.pull_minutes AS ticketing_pull_minutes
	FROM projects p JOIN teams tm ON tm.id = p.team_id LEFT JOIN team_ticketing t ON t.team_id = p.team_id
	LEFT JOIN ticketing_connections c ON c.id = t.connection_id`;

export class ProjectRepository {
	constructor(private readonly db: Db) {}

	async list(): Promise<Project[]> {
		return (
			await all<ProjectRow>(
				this.db,
				`${SELECT} WHERE ${inTeams('p.team_id')} ORDER BY p.position, p.created_at, p.id`
			)
		).map(toProject);
	}

	/** `lock` holds the row until the surrounding transaction ends. */
	async find(idOrKey: string, lock: boolean = false): Promise<Project | undefined> {
		return uniqueReference(await this.#findMatching(idOrKey, false, lock), idOrKey);
	}

	async findByKey(key: string): Promise<Project[]> {
		return await this.#findMatching(key, true, false);
	}

	async #findMatching(value: string, keysOnly: boolean, lock: boolean): Promise<Project[]> {
		return (
			await all<ProjectRow>(
				this.db,
				`${SELECT}
				 WHERE (p.id = :id OR (p.key = :key AND (:slug::text IS NULL OR tm.slug = :slug)))
				   AND ${inTeams('p.team_id')}
				 ORDER BY p.id LIMIT :limit${lock ? ' FOR UPDATE OF p' : ''}`,
				{ ...referenceParams(value, keysOnly), limit: keysOnly ? null : 2 }
			)
		).map(toProject);
	}

	/** Not scoped: callers use it for system work such as routing an event to its team. */
	async teamIdOf(projectId: string): Promise<string | undefined> {
		return (
			await one<{ team_id: string }>(
				this.db,
				'SELECT team_id FROM projects WHERE id = :projectId',
				{
					projectId
				}
			)
		)?.team_id;
	}

	async nextPosition(): Promise<number> {
		return (await one<{ next: number }>(
			this.db,
			'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM projects'
		))!.next;
	}

	async setPosition(id: string, position: number): Promise<void> {
		await run(this.db, 'UPDATE projects SET position = :position WHERE id = :id', { id, position });
	}

	async setTeam(project: Pick<Project, 'id' | 'key'>, teamId: string): Promise<void> {
		try {
			await run(
				this.db,
				'UPDATE projects SET team_id = :teamId WHERE id = :id AND ' + inTeams('team_id'),
				{ id: project.id, teamId }
			);
		} catch (error) {
			if (
				typeof error === 'object' &&
				error !== null &&
				'constraint' in error &&
				error.constraint === 'projects_team_key'
			)
				throw projectKeyConflict(project.key);
			throw error;
		}
	}

	async insert(project: Omit<Project, 'teamSlug'>): Promise<void> {
		const { changes } = await run(
			this.db,
			`INSERT INTO projects (id, team_id, key, name, description, position, created_at, updated_at)
			 VALUES (:id, :teamId, :key, :name, :description, :position, :createdAt, :updatedAt)
			 ON CONFLICT (team_id, key) DO NOTHING`,
			{
				id: project.id,
				teamId: project.teamId,
				key: project.key,
				name: project.name,
				description: project.description,
				position: project.position,
				createdAt: project.createdAt,
				updatedAt: project.updatedAt
			}
		);
		if (changes === 0) throw projectKeyConflict(project.key);
	}

	async update(project: Project): Promise<void> {
		await run(
			this.db,
			'UPDATE projects SET name = :name, description = :description, updated_at = :updatedAt WHERE id = :id',
			{
				id: project.id,
				name: project.name,
				description: project.description,
				updatedAt: project.updatedAt
			}
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM projects WHERE id = :id', { id });
	}

	async nextSequence(id: string, kind: 'epic' | 'task'): Promise<number> {
		const column = kind === 'epic' ? 'epic_seq' : 'task_seq';
		const row = await one<{ seq: number }>(
			this.db,
			`UPDATE projects SET ${column} = ${column} + 1 WHERE id = :id RETURNING ${column} AS seq`,
			{ id }
		);
		return row!.seq;
	}
}

const projectKeyConflict = (key: string) =>
	new ConflictError(`Project key '${key}' is already used in this team`);
