import { TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import { STAGES, type WorkStatus } from '#lib/shared/domain/constants.ts';
import { setStageStatusSchema, type SetStageStatusInput } from '#lib/shared/domain/schemas.ts';
import type { Epic, StageStatuses, Task } from '#lib/shared/domain/types.ts';
import {
	InvalidInputError,
	OpenQuestionsError,
	SpecsNotApprovedError,
	TaskBlockedError
} from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import { systemSource } from '../../core/viewer.ts';
import { requireEpic, requireTask } from '../planning/lookup.ts';
import type { TaskContext } from './task-context.ts';

/** A stage can start only once every earlier stage is done; moving a stage back to todo resets the later ones. */
export function nextStages(task: Task, changes: Partial<StageStatuses>): StageStatuses {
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

export function assertNotCancelled(task: Task) {
	if (task.cancelledAt) {
		throw new InvalidInputError(`Task ${task.key} is cancelled; restore it first`);
	}
}

export function assertNotBlocked(task: Task) {
	if (task.blockedAt) throw new TaskBlockedError(task.key, task.blockReason);
}

/**
 * The start guards read the epic's open questions and spec approval, which change under the epic's
 * lock. A shared lock taken before the task's (the order every other flow uses) makes them hold until
 * commit while tasks of one epic still change in parallel.
 */
export async function lockEpicOf(ctx: TaskContext, taskIdOrKey: string) {
	await requireEpic(ctx.lookup, (await requireTask(ctx.lookup, taskIdOrKey)).epicId, 'share');
}

/** Work that already started may continue; only starting a stage waits for questions and, when the epic has specs, their approval. */
export async function assertCanChange(
	ctx: TaskContext,
	epic: Epic,
	from: WorkStatus,
	to: WorkStatus
) {
	// A pulled ticket state wins over the guard: the work already started in the ticket.
	if (systemSource() === TICKET_SYNC_SOURCE || from !== 'todo' || to === 'todo') return;
	const open = await ctx.repos.questions.countOpen(epic.id);
	if (open > 0) throw new OpenQuestionsError(epic.key, open);
	if (!epic.specsApprovedAt && (await ctx.repos.specs.countByEpic(epic.id)) > 0)
		throw new SpecsNotApprovedError(epic.key);
}

export async function setStage(
	ctx: TaskContext,
	idOrKey: string,
	input: SetStageStatusInput,
	actor: string
): Promise<Task> {
	const { stage, status, note } = setStageStatusSchema.parse(input);
	return await transaction(ctx.deps.db, async () => {
		await lockEpicOf(ctx, idOrKey);
		const current = await requireTask(ctx.lookup, idOrKey, true);
		assertNotCancelled(current);
		assertNotBlocked(current);
		if (current.stages[stage] === status) return current;
		const epic = await requireEpic(ctx.lookup, current.epicId);
		await assertCanChange(ctx, epic, current.stages[stage], status);
		const task: Task = {
			...current,
			stages: nextStages(current, { [stage]: status }),
			updatedAt: now()
		};
		await ctx.repos.tasks.update(task);
		for (const changed of STAGES.filter((s) => current.stages[s] !== task.stages[s])) {
			await ctx.deps.events.emit({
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
