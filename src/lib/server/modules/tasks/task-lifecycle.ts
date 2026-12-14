import { isHumanActor } from '#lib/shared/domain/actors.ts';
import {
	blockTaskSchema,
	cancelTaskSchema,
	type BlockTaskInput,
	type CancelTaskInput
} from '#lib/shared/domain/schemas.ts';
import type { Task } from '#lib/shared/domain/types.ts';
import { currentAuthor } from '../../core/author.ts';
import { ConflictError, ForbiddenError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import { requireEpic, requireTask } from '../planning/lookup.ts';
import type { TaskContext } from './task-context.ts';

/** Idempotent: a task that is already cancelled is returned as is. */
export async function cancelTask(
	ctx: TaskContext,
	idOrKey: string,
	input: CancelTaskInput,
	actor: string | null
): Promise<Task> {
	const { reason } = cancelTaskSchema.parse(input);
	return await transaction(ctx.deps.db, async () => {
		const current = await requireTask(ctx.lookup, idOrKey, true);
		if (current.cancelledAt) return current;
		const epic = await requireEpic(ctx.lookup, current.epicId);
		const timestamp = now();
		const task: Task = { ...current, cancelledAt: timestamp, updatedAt: timestamp };
		await ctx.repos.tasks.update(task);
		await ctx.deps.events.emit({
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
export async function restoreTask(ctx: TaskContext, idOrKey: string, actor: string): Promise<Task> {
	return await transaction(ctx.deps.db, async () => {
		const current = await requireTask(ctx.lookup, idOrKey, true);
		if (!current.cancelledAt) return current;
		const epic = await requireEpic(ctx.lookup, current.epicId);
		const task: Task = { ...current, cancelledAt: null, updatedAt: now() };
		await ctx.repos.tasks.update(task);
		await ctx.deps.events.emit({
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
export async function blockTask(
	ctx: TaskContext,
	idOrKey: string,
	input: BlockTaskInput,
	actor: string
): Promise<Task> {
	const { reason } = blockTaskSchema.parse(input);
	return await transaction(ctx.deps.db, async () => {
		const current = await requireTask(ctx.lookup, idOrKey, true);
		if (current.cancelledAt)
			throw new ConflictError(`Task ${current.key} is cancelled; restore it first`);
		if (current.blockedAt) return current;
		const epic = await requireEpic(ctx.lookup, current.epicId);
		const timestamp = now();
		const task: Task = {
			...current,
			blockedAt: timestamp,
			blockedBy: currentAuthor(actor),
			blockReason: reason ?? null,
			updatedAt: timestamp
		};
		await ctx.repos.tasks.update(task);
		await ctx.deps.events.emit({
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
export async function unblockTask(ctx: TaskContext, idOrKey: string, actor: string): Promise<Task> {
	return await transaction(ctx.deps.db, async () => {
		if (!isHumanActor(actor))
			throw new ForbiddenError('Only a person can unblock a task, from the Briefline UI');
		const current = await requireTask(ctx.lookup, idOrKey, true);
		if (!current.blockedAt) return current;
		const epic = await requireEpic(ctx.lookup, current.epicId);
		const task: Task = {
			...current,
			blockedAt: null,
			blockedBy: null,
			blockReason: null,
			updatedAt: now()
		};
		await ctx.repos.tasks.update(task);
		await ctx.deps.events.emit({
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
