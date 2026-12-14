import { moveTaskSchema, type MoveTaskInput } from '#lib/shared/domain/schemas.ts';
import type { Task } from '#lib/shared/domain/types.ts';
import { InvalidInputError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import { placeBefore, renumber } from '../planning/ordering.ts';
import { requireEpic, requireTask } from '../planning/lookup.ts';
import { emitTaskEvent, type TaskContext } from './task-context.ts';
import { assertNotBlocked, assertNotCancelled, setStage } from './task-stages.ts';

/**
 * Moves a task on the board: optionally changes one stage status, and places it before
 * another task of the same epic (or last). Reordering alone is cosmetic, so it is not logged.
 */
export async function moveTask(
	ctx: TaskContext,
	idOrKey: string,
	input: MoveTaskInput,
	actor: string
): Promise<Task> {
	const { stage, status, beforeTask, note, epic: destination } = moveTaskSchema.parse(input);
	if ((stage === undefined) !== (status === undefined)) {
		throw new InvalidInputError('Send stage and status together');
	}
	const { repos, lookup } = ctx;
	return await transaction(ctx.deps.db, async () => {
		const peek = await requireTask(lookup, idOrKey);
		const source = await requireEpic(lookup, peek.epicId);
		const target = destination ? await requireEpic(lookup, destination) : source;
		// Epics before the task, in id order, as task creation does, so concurrent moves cannot deadlock.
		for (const id of [...new Set([source.id, target.id])].sort())
			await requireEpic(lookup, id, true);
		const task = await requireTask(lookup, idOrKey, true);
		if (target.projectId !== source.projectId)
			throw new InvalidInputError('Tasks can only move within the same project');
		if (stage && status) {
			assertNotCancelled(task);
			assertNotBlocked(task);
		}
		const transferring = target.id !== source.id;
		const before = beforeTask ? await requireTask(lookup, beforeTask) : null;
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
		if (stage && status) await setStage(ctx, task.id, { stage, status, note }, actor);
		if ((beforeTask !== undefined || transferring) && before?.id !== task.id) {
			const order = placeBefore(await repos.tasks.listByEpic(target.id), task, before);
			await renumber(order, (id, position) => repos.tasks.setPosition(id, position), task.id);
		}
		if (transferring) {
			await renumber(await repos.tasks.listByEpic(source.id), (id, position) =>
				repos.tasks.setPosition(id, position)
			);
			await emitTaskEvent(ctx, 'task.updated', source, task, actor, ['epicId']);
			await emitTaskEvent(ctx, 'task.updated', target, await requireTask(lookup, task.id), actor, [
				'epicId'
			]);
		}
		return await requireTask(lookup, task.id);
	});
}
