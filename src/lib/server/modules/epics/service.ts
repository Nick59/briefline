import { currentAuthor } from '../../core/author.ts';
import { computeProgress, taskOverallStatus } from '#lib/shared/domain/progress.ts';
import {
	createEpicSchema,
	moveEpicSchema,
	updateEpicSchema,
	type CreateEpicInput,
	type MoveEpicInput,
	type UpdateEpicInput
} from '#lib/shared/domain/schemas.ts';
import type { Epic, EpicDetail, EpicSummary, ExternalRef } from '#lib/shared/domain/types.ts';
import { advisoryLock, transaction } from '../../db/connection.ts';
import { EpicHasOpenTasksError, InvalidInputError } from '../../core/errors.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import { newId, now } from '../../core/ids.ts';
import {
	requireEpic,
	requireProject,
	planningLookup,
	type PlanningLookup
} from '../planning/lookup.ts';
import { toSpecSummary } from '../specs/summary.ts';
import type { SpecService } from '../specs/service.ts';
import type { TaskService } from '../tasks/service.ts';

const normalizeRef = (
	ref: { provider: string; key: string; url?: string | null } | null | undefined
): ExternalRef | null =>
	ref ? { provider: ref.provider, key: ref.key, url: ref.url ?? null } : null;

export class EpicService {
	readonly #lookup: PlanningLookup;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories,
		private readonly tasks: TaskService,
		private readonly specs: SpecService
	) {
		this.#lookup = planningLookup(repos);
	}

	async list(projectIdOrKey: string, { archived = false } = {}): Promise<EpicSummary[]> {
		const { repos } = this;
		const project = await requireProject(this.#lookup, projectIdOrKey);
		const questionCounts = await repos.questions.countByProject(project.id);
		const summaries: EpicSummary[] = [];
		for (const epic of (await repos.epics.listByProject(project.id)).filter(
			(epic) => !!epic.archivedAt === archived
		)) {
			const tasks = await repos.tasks.listByEpic(epic.id);
			summaries.push({
				...epic,
				progress: computeProgress(tasks),
				taskCount: tasks.filter((task) => !task.cancelledAt).length,
				openQuestions: questionCounts.get(epic.id)?.open ?? 0,
				questionCount: questionCounts.get(epic.id)?.total ?? 0,
				specsRequired: (await repos.specs.countByEpic(epic.id)) > 0
			});
		}
		return summaries;
	}

	/** Epics an agent can work on now, in the user's order. An epic whose unfinished tasks are all blocked has nothing to start. */
	async workToDo(projectIdOrKey: string): Promise<EpicSummary[]> {
		const work: EpicSummary[] = [];
		for (const epic of await this.list(projectIdOrKey)) {
			if (
				epic.openQuestions === 0 &&
				(!epic.specsRequired || epic.specsApprovedAt) &&
				epic.progress.status !== 'done' &&
				!(await this.#allOpenTasksBlocked(epic.id))
			)
				work.push(epic);
		}
		return work;
	}

	async #allOpenTasksBlocked(epicId: string) {
		const open = (await this.repos.tasks.listByEpic(epicId)).filter(
			(task) => !task.cancelledAt && taskOverallStatus(task.stages) !== 'done'
		);
		return open.length > 0 && open.every((task) => task.blockedAt);
	}

	/** Archives every finished epic of the project; an epic without active tasks is never done. */
	async archiveDone(projectIdOrKey: string, actor: string): Promise<EpicSummary[]> {
		const { db, events } = this.deps;
		const { repos } = this;
		const archivedAt = now();
		return await transaction(db, async () => {
			const done = (await this.list(projectIdOrKey)).filter(
				(epic) => epic.progress.status === 'done'
			);
			for (const summary of done) {
				const epic = await requireEpic(this.#lookup, summary.id, true);
				await repos.epics.update({ ...epic, archivedAt, updatedAt: archivedAt });
				await events.emit({
					type: 'epic.updated',
					projectId: epic.projectId,
					epicId: epic.id,
					taskId: null,
					actor,
					data: { key: epic.key, title: epic.title, fields: ['archivedAt'] }
				});
			}
			return done.map((epic) => ({ ...epic, archivedAt }));
		});
	}

	async get(idOrKey: string): Promise<Epic> {
		return await requireEpic(this.#lookup, idOrKey);
	}

	async detail(idOrKey: string): Promise<EpicDetail> {
		const { repos } = this;
		const epic = await this.get(idOrKey);
		const project = await requireProject(this.#lookup, epic.projectId);
		const tasks = await repos.tasks.listByEpic(epic.id);
		const questions = await repos.questions.listByEpic(epic.id);
		return {
			...epic,
			project: { id: project.id, key: project.key, name: project.name },
			progress: computeProgress(tasks),
			tasks,
			specs: (await repos.specs.listByEpic(epic.id)).map(toSpecSummary),
			questions,
			openQuestions: await repos.questions.countOpen(epic.id),
			questionCount: questions.length,
			specsRequired: (await repos.specs.countByEpic(epic.id)) > 0
		};
	}

	/** Creates the epic with its whole plan (tasks, specs) in one transaction. */
	async create(projectIdOrKey: string, input: CreateEpicInput, actor: string): Promise<EpicDetail> {
		const data = createEpicSchema.parse(input);
		const { db, events } = this.deps;
		const { repos } = this;

		return await transaction(db, async () => {
			const project = await requireProject(this.#lookup, projectIdOrKey);
			await advisoryLock(db, `epics:${project.id}`);
			const timestamp = now();
			const epic: Epic = {
				id: newId(),
				specsApprovedAt: null,
				specsApprovedBy: null,
				archivedAt: null,
				projectId: project.id,
				key: `${project.key}-E${await repos.projects.nextSequence(project.id, 'epic')}`,
				title: data.title,
				summary: data.summary,
				externalRef: normalizeRef(data.externalRef),
				targetDate: data.targetDate ?? null,
				position: await repos.epics.nextPosition(project.id),
				createdAt: timestamp,
				updatedAt: timestamp
			};
			await repos.epics.insert(epic);

			for (const { specs = [], ...taskInput } of data.tasks ?? []) {
				const task = await this.tasks.insert(epic, taskInput);
				for (const spec of specs) await this.specs.insert(epic.id, task.id, spec, actor);
			}
			for (const spec of data.specs ?? []) await this.specs.insert(epic.id, null, spec, actor);
			await events.emit({
				type: 'epic.created',
				projectId: project.id,
				epicId: epic.id,
				taskId: null,
				actor,
				data: { key: epic.key, title: epic.title }
			});
			return await this.detail(epic.id);
		});
	}

	async update(idOrKey: string, input: UpdateEpicInput, actor: string | null): Promise<Epic> {
		const data = updateEpicSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const current = await requireEpic(this.#lookup, idOrKey, true);
			const openTasks =
				data.archived && !current.archivedAt
					? (await this.repos.tasks.listByEpic(current.id)).filter(
							(task) => !task.cancelledAt && taskOverallStatus(task.stages) !== 'done'
						)
					: [];
			if (openTasks.length > 0 && !data.force)
				throw new EpicHasOpenTasksError(current.key, openTasks.length);
			const epic: Epic = {
				...current,
				title: data.title ?? current.title,
				summary: data.summary ?? current.summary,
				targetDate: data.targetDate === undefined ? current.targetDate : data.targetDate,
				externalRef:
					data.externalRef === undefined ? current.externalRef : normalizeRef(data.externalRef),
				archivedAt:
					data.archived === undefined
						? current.archivedAt
						: data.archived
							? (current.archivedAt ?? now())
							: null,
				updatedAt: now()
			};
			for (const task of openTasks)
				await this.tasks.cancel(task.id, { reason: 'Epic archived' }, actor);
			await this.repos.epics.update(epic);
			await this.deps.events.emit({
				type: 'epic.updated',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: null,
				actor,
				data: { key: epic.key, title: epic.title, fields: Object.keys(data) }
			});
			return epic;
		});
	}

	async approveSpecs(idOrKey: string, actor: string): Promise<Epic> {
		return await transaction(this.deps.db, async () => {
			const current = await requireEpic(this.#lookup, idOrKey, true);
			if (current.specsApprovedAt) return current;
			const epic = {
				...current,
				specsApprovedAt: now(),
				specsApprovedBy: currentAuthor(actor),
				updatedAt: now()
			};
			await this.repos.epics.update(epic);
			await this.deps.events.emit({
				type: 'epic.updated',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: null,
				actor,
				data: { key: epic.key, title: epic.title, fields: ['specsApprovedAt', 'specsApprovedBy'] }
			});
			return epic;
		});
	}

	/** Places an epic before another epic of its project, or last. Reordering is cosmetic, so it is not logged. */
	async move(idOrKey: string, input: MoveEpicInput): Promise<Epic> {
		const { beforeEpic } = moveEpicSchema.parse(input);
		const { db } = this.deps;
		const { repos } = this;
		return await transaction(db, async () => {
			const epic = await this.get(idOrKey);
			const before = beforeEpic ? await this.get(beforeEpic) : null;
			if (before && before.projectId !== epic.projectId)
				throw new InvalidInputError('beforeEpic must belong to the same project');
			if (before?.id === epic.id) return epic;
			await advisoryLock(db, `epics:${epic.projectId}`);
			const order = (await repos.epics.listByProject(epic.projectId)).filter(
				(e) => e.id !== epic.id
			);
			const index = before ? order.findIndex((e) => e.id === before.id) : order.length;
			order.splice(index, 0, epic);
			for (const [position, e] of order.entries()) {
				if (e.position !== position) await repos.epics.setPosition(e.id, position);
			}
			return await this.get(epic.id);
		});
	}

	async delete(idOrKey: string, actor: string) {
		return await transaction(this.deps.db, async () => {
			const epic = await this.get(idOrKey);
			await this.repos.epics.delete(epic.id);
			await this.deps.events.emit({
				type: 'epic.deleted',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: null,
				actor,
				data: { key: epic.key, title: epic.title }
			});
		});
	}
}
