import type { Project, StatusMapping } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';
import { inTeams } from '../../core/viewer.ts';

interface ProjectRow {
	id: string;
	team_id: string;
	key: string;
	name: string;
	description: string;
	ticketing_connection_id: string | null;
	ticketing_provider: string | null;
	ticketing_target: string;
	status_mapping: string;
	position: number;
	ticketing_auto_sync: number;
	ticketing_auto_pull: number;
	ticketing_pull_minutes: number;
	created_at: string;
	updated_at: string;
}

const toProject = (row: ProjectRow): Project => ({
	id: row.id,
	teamId: row.team_id,
	key: row.key,
	name: row.name,
	description: row.description,
	ticketing: {
		connectionId: row.ticketing_connection_id,
		provider: row.ticketing_provider,
		target: fromJson<Record<string, string>>(row.ticketing_target, {}),
		statusMapping: fromJson<StatusMapping>(row.status_mapping, {}),
		autoSync: row.ticketing_auto_sync !== 0,
		autoPull: row.ticketing_auto_pull !== 0,
		pullMinutes: row.ticketing_pull_minutes === 5 ? 5 : 10
	},
	position: row.position,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

const SELECT = `SELECT p.*, c.provider AS ticketing_provider FROM projects p
	LEFT JOIN ticketing_connections c ON c.id = p.ticketing_connection_id`;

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
	async find(idOrKey: string, lock = false): Promise<Project | undefined> {
		const row = await one<ProjectRow>(
			this.db,
			`${SELECT} WHERE (p.id = :v OR p.key = upper(:v)) AND ${inTeams('p.team_id')}${lock ? ' FOR UPDATE OF p' : ''}`,
			{
				v: idOrKey
			}
		);
		return row && toProject(row);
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

	async keyExists(key: string): Promise<boolean> {
		return (await one(this.db, 'SELECT 1 FROM projects WHERE key = :key', { key })) !== undefined;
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

	async setTeam(id: string, teamId: string): Promise<void> {
		await run(this.db, 'UPDATE projects SET team_id = :teamId WHERE id = :id', { id, teamId });
	}

	async insert(project: Project): Promise<void> {
		await run(
			this.db,
			`INSERT INTO projects (id, team_id, key, name, description, ticketing_connection_id, ticketing_target, status_mapping,
			 ticketing_auto_sync, ticketing_auto_pull, ticketing_pull_minutes, position, created_at, updated_at)
			 VALUES (:id, :teamId, :key, :name, :description, :connectionId, :target, :statusMapping, :autoSync, :autoPull, :pullMinutes,
			 :position, :createdAt, :updatedAt)`,
			{
				...this.#params(project),
				teamId: project.teamId,
				key: project.key,
				position: project.position,
				createdAt: project.createdAt
			}
		);
	}

	async update(project: Project): Promise<void> {
		await run(
			this.db,
			`UPDATE projects SET name = :name, description = :description, ticketing_connection_id = :connectionId,
			 ticketing_target = :target, status_mapping = :statusMapping, ticketing_auto_sync = :autoSync,
			 ticketing_auto_pull = :autoPull,
			 ticketing_pull_minutes = :pullMinutes, updated_at = :updatedAt WHERE id = :id`,
			this.#params(project)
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

	#params(project: Project) {
		return {
			id: project.id,
			name: project.name,
			description: project.description,
			connectionId: project.ticketing.connectionId,
			target: toJson(project.ticketing.target) ?? '{}',
			statusMapping: toJson(project.ticketing.statusMapping) ?? '{}',
			autoSync: project.ticketing.autoSync ? 1 : 0,
			autoPull: project.ticketing.autoPull ? 1 : 0,
			pullMinutes: project.ticketing.pullMinutes,
			updatedAt: project.updatedAt
		};
	}
}
