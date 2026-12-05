import { computeProgress } from '#lib/shared/domain/progress.ts';
import {
	createProjectSchema,
	moveProjectSchema,
	updateProjectSchema,
	type CreateProjectInput,
	type MoveProjectInput,
	type UpdateProjectInput
} from '#lib/shared/domain/schemas.ts';
import type { Project, ProjectSummary } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import { ConflictError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { advisoryLock, transaction } from '../../db/connection.ts';
import { requireProject, planningLookup, type PlanningLookup } from '../planning/lookup.ts';
import { requireTeam, type PersonalTeamLookup } from '../../core/lookup.ts';

export class ProjectService {
	readonly #lookup: PlanningLookup;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories,
		private readonly personalTeam: PersonalTeamLookup,
		private readonly afterDelete: () => void | Promise<void> = () => {}
	) {
		this.#lookup = planningLookup(repos);
	}

	async list(): Promise<ProjectSummary[]> {
		const { repos } = this;
		const summaries: ProjectSummary[] = [];
		for (const project of await repos.projects.list()) {
			summaries.push({
				...project,
				epicCount: (await repos.epics.listByProject(project.id)).length,
				progress: computeProgress(await repos.tasks.listByProject(project.id))
			});
		}
		return summaries;
	}

	/** Not scoped by the viewer: routes live events to the teams that may see them. */
	async teamIdOf(projectId: string): Promise<string | undefined> {
		return await this.repos.projects.teamIdOf(projectId);
	}

	async get(idOrKey: string): Promise<Project> {
		return await requireProject(this.#lookup, idOrKey);
	}

	async create(input: CreateProjectInput, actor: string): Promise<Project> {
		const data = createProjectSchema.parse(input);
		const { events } = this.deps;
		const { repos } = this;
		return await transaction(this.deps.db, async () => {
			await advisoryLock(this.deps.db, 'projects');
			if (await repos.projects.keyExists(data.key))
				throw new ConflictError(`Project key '${data.key}' is already used`);
			const timestamp = now();
			const project: Project = {
				id: newId(),
				teamId: await requireTeam(this.personalTeam, data.teamId),
				key: data.key,
				name: data.name,
				description: data.description,
				ticketing: {
					connectionId: null,
					provider: null,
					target: {},
					statusMapping: {},
					autoSync: true,
					autoPull: false,
					pullMinutes: 10
				},
				position: await repos.projects.nextPosition(),
				createdAt: timestamp,
				updatedAt: timestamp
			};
			await repos.projects.insert(project);
			await events.emit({
				type: 'project.created',
				projectId: project.id,
				epicId: null,
				taskId: null,
				actor,
				data: { name: project.name }
			});
			return project;
		});
	}

	async update(idOrKey: string, input: UpdateProjectInput, actor: string): Promise<Project> {
		const data = updateProjectSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const current = await requireProject(this.#lookup, idOrKey, true);
			const project: Project = {
				...current,
				name: data.name ?? current.name,
				description: data.description ?? current.description,
				updatedAt: now()
			};
			await this.repos.projects.update(project);
			await this.deps.events.emit({
				type: 'project.updated',
				projectId: project.id,
				epicId: null,
				taskId: null,
				actor,
				data: { name: project.name }
			});
			return project;
		});
	}

	/** Places a project before another one, or last. Reordering is cosmetic, so it is not logged. */
	async move(idOrKey: string, input: MoveProjectInput): Promise<Project> {
		const { beforeProject } = moveProjectSchema.parse(input);
		const { db } = this.deps;
		const { repos } = this;
		return await transaction(db, async () => {
			const project = await this.get(idOrKey);
			const before = beforeProject ? await this.get(beforeProject) : null;
			if (before?.id === project.id) return project;
			await advisoryLock(db, 'projects');
			const order = (await repos.projects.list()).filter((p) => p.id !== project.id);
			const index = before ? order.findIndex((p) => p.id === before.id) : order.length;
			order.splice(index, 0, project);
			for (const [position, p] of order.entries()) {
				if (p.position !== position) await repos.projects.setPosition(p.id, position);
			}
			return await this.get(project.id);
		});
	}

	/** Called by Identity inside its own transaction, so the move commits or rolls back with it. */
	async setTeam(projectId: string, teamId: string): Promise<void> {
		await this.repos.projects.setTeam(projectId, teamId);
	}

	/** Called by Ticketing inside its own transaction; the caller emits the event. */
	async setTicketing(current: Project, ticketing: Project['ticketing']): Promise<Project> {
		const project: Project = { ...current, ticketing, updatedAt: now() };
		await this.repos.projects.update(project);
		return project;
	}

	async delete(idOrKey: string) {
		await transaction(this.deps.db, async () => {
			await this.repos.projects.delete((await this.get(idOrKey)).id);
			await this.deps.db.afterCommit(() => this.afterDelete());
		});
	}
}
