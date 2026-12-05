import { currentAuthor } from '../../core/author.ts';
import { ANONYMOUS_ACTORS, isHumanActor, TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import { PRIORITIES, STAGES, type WorkStatus } from '#lib/shared/domain/constants.ts';
import {
	blockTaskSchema,
	cancelTaskSchema,
	createTaskSchema,
	moveTaskSchema,
	setStageStatusSchema,
	updateTaskSchema,
	type BlockTaskInput,
	type CancelTaskInput,
	type CreateTaskInput,
	type MoveTaskInput,
	type SetStageStatusInput,
	type UpdateTaskInput
} from '#lib/shared/domain/schemas.ts';
import type { Epic, StageStatuses, Task, TaskDetail } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import {
	ConflictError,
	ForbiddenError,
	InvalidInputError,
	OpenQuestionsError,
	SpecsNotApprovedError,
	TaskBlockedError
} from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import {
	requireEpic,
	requireProject,
	requireTask,
	planningLookup,
	type PlanningLookup
} from '../planning/lookup.ts';
import { systemSource } from '../../core/viewer.ts';
import { toSpecSummary } from '../specs/summary.ts';

export class TaskService {
	readonly #lookup: PlanningLookup;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories
	) {
		this.#lookup = planningLookup(repos);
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
			project: { id: project.id, key: project.key, name: project.name },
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
			await this.#emit('task.created', epic, task, actor);
			return task;
		});
	}

	async update(idOrKey: string, input: UpdateTaskInput, actor: string | null): Promise<Task> {
		const data = updateTaskSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			if (data.stages) await this.#lockEpicOf(idOrKey);
			const current = await requireTask(this.#lookup, idOrKey, true);
			const epic = await requireEpic(this.#lookup, current.epicId);
			if (data.stages) {
				this.#assertNotCancelled(current);
				this.#assertNotBlocked(current);
			}
			for (const stage of STAGES) {
				const to = data.stages?.[stage];
				if (to) await this.#assertCanChange(epic, current.stages[stage], to);
			}
			const task: Task = {
				...current,
				title: data.title ?? current.title,
				description: data.description ?? current.description,
				summary: data.summary ?? current.summary,
				priority: data.priority ?? current.priority,
				assignee: data.assignee === undefined ? current.assignee : data.assignee,
				stages: this.#nextStages(current, data.stages ?? {}),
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
			if (fields.length) await this.#emit('task.updated', epic, task, actor, fields);
			return task;
		});
	}

	async setStage(idOrKey: string, input: SetStageStatusInput, actor: string): Promise<Task> {
		const { stage, status, note } = setStageStatusSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			await this.#lockEpicOf(idOrKey);
			const current = await requireTask(this.#lookup, idOrKey, true);
			this.#assertNotCancelled(current);
			this.#assertNotBlocked(current);
			if (current.stages[stage] === status) return current;
			const epic = await requireEpic(this.#lookup, current.epicId);
			await this.#assertCanChange(epic, current.stages[stage], status);
			const task: Task = {
				...current,
				stages: this.#nextStages(current, { [stage]: status }),
				updatedAt: now()
			};
			await this.repos.tasks.update(task);
			for (const changed of STAGES.filter((s) => current.stages[s] !== task.stages[s])) {
				await this.deps.events.emit({
					type: 'task.stage_changed',
					projectId: epic.projectId,
					epicId: epic.id,
					taskId: task.id,
					actor,
					data: {
						key: task.key,
						title: task.title,
						stage: changed,
						from: current.stages[changed],
						to: task.stages[changed],
						note: changed === stage ? note : undefined
					}
				});
			}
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

	/**
	 * Moves a task on the board: optionally changes one stage status, and places it before
	 * another task of the same epic (or last). Reordering alone is cosmetic, so it is not logged.
	 */
	async move(idOrKey: string, input: MoveTaskInput, actor: string): Promise<Task> {
		const { stage, status, beforeTask, note, epic: destination } = moveTaskSchema.parse(input);
		if ((stage === undefined) !== (status === undefined)) {
			throw new InvalidInputError('Send stage and status together');
		}
		const { repos } = this;
		return await transaction(this.deps.db, async () => {
			const peek = await requireTask(this.#lookup, idOrKey);
			const source = await requireEpic(this.#lookup, peek.epicId);
			const target = destination ? await requireEpic(this.#lookup, destination) : source;
			// Epics before the task, in id order, as task creation does, so concurrent moves cannot deadlock.
			for (const id of [...new Set([source.id, target.id])].sort())
				await requireEpic(this.#lookup, id, true);
			const task = await requireTask(this.#lookup, idOrKey, true);
			if (target.projectId !== source.projectId)
				throw new InvalidInputError('Tasks can only move within the same project');
			if (stage && status) {
				this.#assertNotCancelled(task);
				this.#assertNotBlocked(task);
			}
			const transferring = target.id !== source.id;
			const before = beforeTask ? await this.get(beforeTask) : null;
			if (before && before.epicId !== target.id) {
				throw new InvalidInputError(`Task ${before.key} is not in the same epic`);
			}

			if (transferring) {
				await repos.tasks.update({
					...task,
					epicId: target.id,
					position: await repos.tasks.nextPosition(target.id),
					updatedAt: now()
				});
				await repos.specs.moveTaskSpecs(task.id, target.id);
			}
			if (stage && status) await this.setStage(task.id, { stage, status, note }, actor);
			if ((beforeTask !== undefined || transferring) && before?.id !== task.id) {
				const order = (await repos.tasks.listByEpic(target.id)).filter((t) => t.id !== task.id);
				const index = before ? order.findIndex((t) => t.id === before.id) : order.length;
				order.splice(index, 0, task);
				for (const [position, t] of order.entries()) {
					if (t.position !== position || t.id === task.id)
						await repos.tasks.setPosition(t.id, position);
				}
			}
			if (transferring) {
				for (const [position, t] of (await repos.tasks.listByEpic(source.id)).entries()) {
					if (t.position !== position) await repos.tasks.setPosition(t.id, position);
				}
				await this.#emit('task.updated', source, task, actor, ['epicId']);
				await this.#emit('task.updated', target, await this.get(task.id), actor, ['epicId']);
			}
			return await this.get(task.id);
		});
	}

	/** Idempotent: a task that is already cancelled is returned as is. */
	async cancel(idOrKey: string, input: CancelTaskInput, actor: string | null): Promise<Task> {
		const { reason } = cancelTaskSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const current = await requireTask(this.#lookup, idOrKey, true);
			if (current.cancelledAt) return current;
			const epic = await requireEpic(this.#lookup, current.epicId);
			const timestamp = now();
			const task: Task = { ...current, cancelledAt: timestamp, updatedAt: timestamp };
			await this.repos.tasks.update(task);
			await this.deps.events.emit({
				type: 'task.cancelled',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: task.id,
				actor,
				data: { key: task.key, title: task.title, reason }
			});
			return task;
		});
	}

	/** Idempotent: a task that is not cancelled is returned as is. */
	async restore(idOrKey: string, actor: string): Promise<Task> {
		return await transaction(this.deps.db, async () => {
			const current = await requireTask(this.#lookup, idOrKey, true);
			if (!current.cancelledAt) return current;
			const epic = await requireEpic(this.#lookup, current.epicId);
			const task: Task = { ...current, cancelledAt: null, updatedAt: now() };
			await this.repos.tasks.update(task);
			await this.deps.events.emit({
				type: 'task.restored',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: task.id,
				actor,
				data: { key: task.key, title: task.title }
			});
			return task;
		});
	}

	/** Idempotent: a task that is already blocked is returned as is, with its first reason. */
	async block(idOrKey: string, input: BlockTaskInput, actor: string): Promise<Task> {
		const { reason } = blockTaskSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const current = await requireTask(this.#lookup, idOrKey, true);
			if (current.cancelledAt)
				throw new ConflictError(`Task ${current.key} is cancelled; restore it first`);
			if (current.blockedAt) return current;
			const epic = await requireEpic(this.#lookup, current.epicId);
			const timestamp = now();
			const task: Task = {
				...current,
				blockedAt: timestamp,
				blockedBy: currentAuthor(actor),
				blockReason: reason ?? null,
				updatedAt: timestamp
			};
			await this.repos.tasks.update(task);
			await this.deps.events.emit({
				type: 'task.blocked',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: task.id,
				actor,
				data: { key: task.key, title: task.title, reason }
			});
			return task;
		});
	}

	/** Only a person lifts a block, so an agent cannot clear a blocker it was told to respect. Idempotent. */
	async unblock(idOrKey: string, actor: string): Promise<Task> {
		return await transaction(this.deps.db, async () => {
			if (!isHumanActor(actor))
				throw new ForbiddenError('Only a person can unblock a task, from the Briefline UI');
			const current = await requireTask(this.#lookup, idOrKey, true);
			if (!current.blockedAt) return current;
			const epic = await requireEpic(this.#lookup, current.epicId);
			const task: Task = {
				...current,
				blockedAt: null,
				blockedBy: null,
				blockReason: null,
				updatedAt: now()
			};
			await this.repos.tasks.update(task);
			await this.deps.events.emit({
				type: 'task.unblocked',
				projectId: epic.projectId,
				epicId: epic.id,
				taskId: task.id,
				actor,
				data: { key: task.key, title: task.title }
			});
			return task;
		});
	}

	async delete(idOrKey: string, actor: string) {
		return await transaction(this.deps.db, async () => {
			const task = await requireTask(this.#lookup, idOrKey, true);
			const epic = await requireEpic(this.#lookup, task.epicId);
			await this.repos.tasks.delete(task.id);
			await this.#emit('task.deleted', epic, task, actor);
		});
	}

	/** A stage can start only once every earlier stage is done; moving a stage back to todo resets the later ones. */
	#nextStages(task: Task, changes: Partial<StageStatuses>): StageStatuses {
		const stages = { ...task.stages, ...changes };
		STAGES.forEach((stage, i) => {
			// Restarting a stage invalidates every later one.
			if (changes[stage] === 'todo' && task.stages[stage] !== 'todo')
				STAGES.slice(i + 1).forEach((later) => (stages[later] = 'todo'));
		});
		STAGES.forEach((stage, i) => {
			const blocker = STAGES.slice(0, i).find((prev) => stages[prev] !== 'done');
			// Stages saved before this rule existed stay editable while the update leaves them alone.
			const touched = STAGES.slice(0, i + 1).some((s) => stages[s] !== task.stages[s]);
			if (touched && stages[stage] !== 'todo' && blocker)
				throw new InvalidInputError(`Task ${task.key}: finish ${blocker} before ${stage}`);
		});
		return stages;
	}

	#assertNotCancelled(task: Task) {
		if (task.cancelledAt) {
			throw new InvalidInputError(`Task ${task.key} is cancelled; restore it first`);
		}
	}

	#assertNotBlocked(task: Task) {
		if (task.blockedAt) throw new TaskBlockedError(task.key, task.blockReason);
	}

	/**
	 * The start guards read the epic's open questions and spec approval, which change under the epic's
	 * lock. A shared lock taken before the task's (the order every other flow uses) makes them hold until
	 * commit while tasks of one epic still change in parallel.
	 */
	async #lockEpicOf(taskIdOrKey: string) {
		await requireEpic(this.#lookup, (await requireTask(this.#lookup, taskIdOrKey)).epicId, 'share');
	}

	/** Work that already started may continue; only starting a stage waits for questions and, when the epic has specs, their approval. */
	async #assertCanChange(epic: Epic, from: WorkStatus, to: WorkStatus) {
		// A pulled ticket state wins over the guard: the work already started in the ticket.
		if (systemSource() === TICKET_SYNC_SOURCE || from !== 'todo' || to === 'todo') return;
		const open = await this.repos.questions.countOpen(epic.id);
		if (open > 0) throw new OpenQuestionsError(epic.key, open);
		if (!epic.specsApprovedAt && (await this.repos.specs.countByEpic(epic.id)) > 0)
			throw new SpecsNotApprovedError(epic.key);
	}

	async #emit(
		type: 'task.created' | 'task.updated' | 'task.deleted',
		epic: Epic,
		task: Task,
		actor: string | null,
		fields?: string[]
	) {
		await this.deps.events.emit({
			type,
			projectId: epic.projectId,
			epicId: epic.id,
			taskId: type === 'task.deleted' ? null : task.id,
			actor,
			data: { key: task.key, title: task.title, fields }
		});
	}
}
