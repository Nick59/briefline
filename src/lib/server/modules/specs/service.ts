import {
	createSpecSchema,
	type BriefInput,
	updateSpecSchema,
	type CreateSpecInput,
	type UpdateSpecInput
} from '#lib/shared/domain/schemas.ts';
import { profileGuidance } from '#lib/shared/domain/profile-guidance.ts';
import type { HumanBrief, Spec, SpecSummary, SpecVersion } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import { NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import {
	requireEpic,
	requireProject,
	requireTask,
	planningLookup,
	type PlanningLookup
} from '../planning/lookup.ts';
import type { ProfileService } from '../profile/service.ts';
import type { BriefService } from '../briefs/service.ts';
import { toSpecSummary } from './summary.ts';

const agentBrief = (brief: BriefInput, actor = 'agent'): HumanBrief => ({
	...brief,
	source: actor === 'agent' ? 'agent' : `agent:${actor}`,
	generatedAt: now()
});

export class SpecService {
	readonly #lookup: PlanningLookup;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories,
		private readonly profile: Pick<ProfileService, 'get'>,
		private readonly briefs: BriefService
	) {
		this.#lookup = planningLookup(repos);
	}

	async listForEpic(epicIdOrKey: string, includeTaskSpecs = false): Promise<SpecSummary[]> {
		const epic = await requireEpic(this.#lookup, epicIdOrKey);
		return (await this.repos.specs.listByEpic(epic.id, includeTaskSpecs ? undefined : null)).map(
			toSpecSummary
		);
	}

	async listForProject(projectIdOrKey: string): Promise<SpecSummary[]> {
		const project = await requireProject(this.#lookup, projectIdOrKey);
		return (await this.repos.specs.listByProject(project.id)).map(toSpecSummary);
	}

	async listForTask(taskIdOrKey: string): Promise<SpecSummary[]> {
		const task = await requireTask(this.#lookup, taskIdOrKey);
		return (await this.repos.specs.listByEpic(task.epicId, task.id)).map(toSpecSummary);
	}

	async get(id: string, lock = false): Promise<Spec> {
		const spec = await this.repos.specs.find(id, lock);
		if (!spec) throw new NotFoundError('Spec', id);
		return spec;
	}

	/** Newest first; the current content is the last version. */
	async versions(id: string): Promise<SpecVersion[]> {
		const spec = await this.get(id);
		const stored = await this.repos.specs.listVersions(id);
		return [
			...stored.map((v, i) => ({ ...v, version: i + 1, current: false })),
			{
				version: stored.length + 1,
				title: spec.title,
				content: spec.content,
				createdAt: spec.updatedAt,
				current: true
			}
		].reverse();
	}

	/** Inserts without emitting an event; callers emit their own. */
	async insert(
		epicId: string,
		taskId: string | null,
		input: CreateSpecInput,
		actor?: string
	): Promise<Spec> {
		return await transaction(this.deps.db, async () => {
			await requireEpic(this.#lookup, epicId, true);
			return await this.#insert(
				{ epicId, projectId: null, taskId },
				await this.repos.specs.nextPosition({ epicId, taskId }),
				input,
				actor
			);
		});
	}

	async #insert(
		owner: Pick<Spec, 'epicId' | 'projectId' | 'taskId'>,
		position: number,
		input: CreateSpecInput,
		actor?: string
	): Promise<Spec> {
		const data = createSpecSchema.parse(input);
		const timestamp = now();
		const spec: Spec = {
			id: newId(),
			...owner,
			title: data.title,
			kind: data.kind,
			content: data.content,
			brief: data.brief ? agentBrief(data.brief, actor) : null,
			position,
			viewedAt: null,
			createdAt: timestamp,
			updatedAt: timestamp
		};
		await this.repos.specs.insert(spec);
		return spec;
	}

	async createForEpic(epicIdOrKey: string, input: CreateSpecInput, actor: string): Promise<Spec> {
		return await transaction(this.deps.db, async () => {
			const epic = await requireEpic(this.#lookup, epicIdOrKey);
			const spec = await this.insert(epic.id, null, input, actor);
			return await this.#created(spec, actor);
		});
	}

	async createForProject(
		projectIdOrKey: string,
		input: CreateSpecInput,
		actor: string
	): Promise<Spec> {
		return await transaction(this.deps.db, async () => {
			const project = await requireProject(this.#lookup, projectIdOrKey, true);
			const spec = await this.#insert(
				{ epicId: null, projectId: project.id, taskId: null },
				await this.repos.specs.nextPosition({ projectId: project.id }),
				input,
				actor
			);
			return await this.#created(spec, actor);
		});
	}

	async #created(spec: Spec, actor: string): Promise<Spec> {
		await this.#emit('spec.created', spec, actor);
		if (spec.brief) await this.#emit('spec.translated', spec, actor);
		return spec;
	}

	async createForTask(taskIdOrKey: string, input: CreateSpecInput, actor: string): Promise<Spec> {
		return await transaction(this.deps.db, async () => {
			const task = await requireTask(this.#lookup, taskIdOrKey);
			const spec = await this.insert(task.epicId, task.id, input, actor);
			return await this.#created(spec, actor);
		});
	}

	async update(id: string, input: UpdateSpecInput, actor: string): Promise<Spec> {
		const data = updateSpecSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const current = await this.get(id, true);
			const contentChanged = data.content !== undefined && data.content !== current.content;
			const spec: Spec = {
				...current,
				title: data.title ?? current.title,
				kind: data.kind ?? current.kind,
				content: data.content ?? current.content,
				position: data.position ?? current.position,
				// A brief describes one version of the content; it is stale once the content changes.
				brief: data.brief ? agentBrief(data.brief, actor) : contentChanged ? null : current.brief,
				viewedAt: contentChanged ? null : current.viewedAt,
				updatedAt: now()
			};
			await this.repos.specs.update(spec);
			await this.#emit('spec.updated', spec, actor);
			if (data.brief) await this.#emit('spec.translated', spec, actor);
			return spec;
		});
	}

	async delete(id: string, actor: string) {
		return await transaction(this.deps.db, async () => {
			const spec = await this.get(id, true);
			await this.repos.specs.delete(id);
			await this.#emit('spec.deleted', spec, actor);
		});
	}

	async translate(id: string, actor: string, engine?: string): Promise<Spec> {
		const spec = await this.get(id);
		const context = await this.#context(spec);
		const profile = await this.profile.get();
		const brief = await this.briefs.translate(
			{
				title: spec.title,
				content: spec.content,
				context,
				audience: profile ? profileGuidance(profile) : undefined
			},
			engine
		);

		return await transaction(this.deps.db, async () => {
			const latest = await this.get(id, true);
			const updated: Spec = { ...latest, brief, updatedAt: now() };
			await this.repos.specs.update(updated);
			await this.#emit('spec.translated', updated, actor);
			return updated;
		});
	}

	async markViewed(id: string): Promise<Spec> {
		const spec = await this.get(id);
		if (spec.viewedAt) return spec;
		const viewedAt = now();
		await this.repos.specs.markViewed(id, viewedAt);
		return { ...spec, viewedAt };
	}

	async #context(spec: Spec): Promise<string> {
		if (!spec.epicId)
			return `Project "${(await requireProject(this.#lookup, spec.projectId!)).name}"`;
		const epic = await requireEpic(this.#lookup, spec.epicId);
		const task = spec.taskId ? await requireTask(this.#lookup, spec.taskId) : null;
		return task
			? `Task ${task.key} "${task.title}" in epic "${epic.title}"`
			: `Epic "${epic.title}"`;
	}

	async #emit(
		type: 'spec.created' | 'spec.updated' | 'spec.deleted' | 'spec.translated',
		spec: Spec,
		actor: string
	) {
		const { repos } = this;
		const epic = spec.epicId ? await requireEpic(this.#lookup, spec.epicId) : null;
		const project = epic ? null : await requireProject(this.#lookup, spec.projectId!);
		await this.deps.events.emit({
			type,
			projectId: epic?.projectId ?? project!.id,
			epicId: epic?.id ?? null,
			taskId: spec.taskId,
			actor,
			data: {
				key: spec.taskId ? (await repos.tasks.find(spec.taskId))?.key : (epic?.key ?? project!.key),
				title: spec.title
			}
		});
	}
}
