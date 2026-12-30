import { ANONYMOUS_ACTORS, isHumanActor } from '#lib/shared/domain/actors.ts';
import { PRIORITIES, STAGES } from '#lib/shared/domain/constants.ts';
import {
	createTaskSchema,
	updateTaskSchema,
	type BlockTaskInput,
	type CancelTaskInput,
	type CreateTaskInput,
	type MoveTaskInput,
	type SetStageStatusInput,
	type UpdateTaskInput
} from '#lib/shared/domain/schemas.ts';
import type { Epic, Task, TaskDetail } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import { newId, now } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import {
	requireEpic,
	requireProject,
	requireTask,
	planningLookup,
	type PlanningLookup
} from '../planning/lookup.ts';
import { toSpecSummary } from '../specs/summary.ts';
import { emitTaskEvent, type TaskContext } from './task-context.ts';
import { blockTask, cancelTask, restoreTask, unblockTask } from './task-lifecycle.ts';
import { moveTask } from './task-ordering.ts';
import {
	assertCanChange,
	assertNotBlocked,
	assertNotCancelled,
	lockEpicOf,
	nextStages,
	setStage
} from './task-stages.ts';

export class TaskService {
	readonly #lookup: PlanningLookup;
	readonly #ctx: TaskContext;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories
	) {
		this.#lookup = planningLookup(repos);
		this.#ctx = { deps, repos, lookup: this.#lookup };
	}

	async get(idOrKey: string): Promise<Task> {
		return await requireTask(this.#lookup, idOrKey);
	}

	async detail(idOrKey: string): Promise<TaskDetail> {
		const { repos } = this;
		const task = await this.get(idOrKey);
		const epic = await requireEpic(this.#lookup, task.epicId);
		const project = await requireProject(this.#lookup, epic.projectId);
		return {
			...task,
			epic: {
				id: epic.id,
				key: epic.key,
				title: epic.title,
				projectId: epic.projectId,
				externalRef: epic.externalRef,
				specsApprovedAt: epic.specsApprovedAt,
				specsApprovedBy: epic.specsApprovedBy
			},
			project: { id: project.id, key: project.key, name: project.name, teamSlug: project.teamSlug },
			specs: (await repos.specs.listByEpic(epic.id, task.id)).map(toSpecSummary),
			comments: await repos.comments.listByTask(task.id)
		};
	}

	/** Inserts without emitting an event; callers emit their own. */
	async insert(epic: Epic, input: CreateTaskInput): Promise<Task> {
		const data = createTaskSchema.parse(input);
		const { repos } = this;
		return await transaction(this.deps.db, async () => {
			await requireEpic(this.#lookup, epic.id, true);
			const project = await requireProject(this.#lookup, epic.projectId);
			const timestamp = now();
			const siblings = await repos.tasks.listByEpic(epic.id);
			const rank = PRIORITIES.indexOf(data.priority);
			// Slot before the first task with a lower priority; same priority keeps creation order.
			const lower = siblings.find((t) => PRIORITIES.indexOf(t.priority) < rank);
			const position = lower ? lower.position : await repos.tasks.nextPosition(epic.id);
			for (const t of siblings)
				if (t.position >= position) await repos.tasks.setPosition(t.id, t.position + 1);
			const task: Task = {
				id: newId(),
				epicId: epic.id,
				key: `${project.key}-${await repos.projects.nextSequence(project.id, 'task')}`,
				title: data.title,
				description: data.description,
				summary: data.summary,
				priority: data.priority,
				assignee: data.assignee ?? null,
				stages: { dev: 'todo', test: 'todo', deploy: 'todo', ...data.stages },
				externalRef: data.externalRef
					? { ...data.externalRef, url: data.externalRef.url ?? null }
					: null,
				position,
				commentCount: 0,
				cancelledAt: null,
				blockedAt: null,
				blockedBy: null,
				blockReason: null,
				createdAt: timestamp,
				updatedAt: timestamp
			};
			await repos.tasks.insert(task);
			return task;
		});
	}

	async create(epicIdOrKey: string, input: CreateTaskInput, actor: string): Promise<Task> {
		return await transaction(this.deps.db, async () => {
			const epic = await requireEpic(this.#lookup, epicIdOrKey);
			const task = await this.insert(epic, input);
			await emitTaskEvent(this.#ctx, 'task.created', epic, task, actor);
			return task;
		});
	}

	async update(idOrKey: string, input: UpdateTaskInput, actor: string | null): Promise<Task> {
		const data = updateTaskSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			if (data.stages) await lockEpicOf(this.#ctx, idOrKey);
			const current = await requireTask(this.#lookup, idOrKey, true);
			const epic = await requireEpic(this.#lookup, current.epicId);
			if (data.stages) {
				assertNotCancelled(current);
				assertNotBlocked(current);
			}
			for (const stage of STAGES) {
				const to = data.stages?.[stage];
				if (to) await assertCanChange(this.#ctx, epic, current.stages[stage], to);
			}
			const task: Task = {
				...current,
				title: data.title ?? current.title,
				description: data.description ?? current.description,
				summary: data.summary ?? current.summary,
				priority: data.priority ?? current.priority,
				assignee: data.assignee === undefined ? current.assignee : data.assignee,
				stages: nextStages(current, data.stages ?? {}),
				externalRef:
					data.externalRef === undefined
						? current.externalRef
						: data.externalRef && { ...data.externalRef, url: data.externalRef.url ?? null },
				position: data.position ?? current.position,
				updatedAt: now()
			};
			await this.repos.tasks.update(task);

			const changedStages = STAGES.filter((s) => current.stages[s] !== task.stages[s]);
			for (const stage of changedStages) {
				await this.deps.events.emit({
					type: 'task.stage_changed',
					projectId: epic.projectId,
					epicId: epic.id,
					taskId: task.id,
					actor,
					data: {
						key: task.key,
						title: task.title,
						stage,
						from: current.stages[stage],
						to: task.stages[stage]
					}
				});
			}
			const fields = Object.keys(data).filter((f) => f !== 'stages');
			if (fields.length) await emitTaskEvent(this.#ctx, 'task.updated', epic, task, actor, fields);
			return task;
		});
	}

	/** Soft claim: an agent starting an unassigned task becomes its assignee; another agent's claim is reported, not overridden. */
	async claim(task: Task, actor: string): Promise<Task & { claimedBy?: string }> {
		const person = (name: string) => ANONYMOUS_ACTORS.has(name) || isHumanActor(name);
		if (person(actor)) return task;
		if (!task.assignee) return await this.update(task.id, { assignee: actor }, actor);
		return task.assignee !== actor && !person(task.assignee)
			? { ...task, claimedBy: task.assignee }
			: task;
	}

	async setStage(idOrKey: string, input: SetStageStatusInput, actor: string): Promise<Task> {
		return await setStage(this.#ctx, idOrKey, input, actor);
	}

	async move(idOrKey: string, input: MoveTaskInput, actor: string): Promise<Task> {
		return await moveTask(this.#ctx, idOrKey, input, actor);
	}

	async cancel(idOrKey: string, input: CancelTaskInput, actor: string | null): Promise<Task> {
		return await cancelTask(this.#ctx, idOrKey, input, actor);
	}

	async restore(idOrKey: string, actor: string): Promise<Task> {
		return await restoreTask(this.#ctx, idOrKey, actor);
	}

	async block(idOrKey: string, input: BlockTaskInput, actor: string): Promise<Task> {
		return await blockTask(this.#ctx, idOrKey, input, actor);
	}

	async unblock(idOrKey: string, actor: string): Promise<Task> {
		return await unblockTask(this.#ctx, idOrKey, actor);
	}

	async delete(idOrKey: string, actor: string) {
		return await transaction(this.deps.db, async () => {
			const task = await requireTask(this.#lookup, idOrKey, true);
			const epic = await requireEpic(this.#lookup, task.epicId);
			await this.repos.tasks.delete(task.id);
			await emitTaskEvent(this.#ctx, 'task.deleted', epic, task, actor);
		});
	}
}
