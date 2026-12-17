import { z } from 'zod';
import {
	blockTaskSchema,
	cancelTaskSchema,
	createTaskSchema,
	moveTaskSchema,
	setStageStatusSchema,
	stageSchema,
	updateTaskSchema,
	workStatusSchema
} from '#lib/shared/domain/schemas.ts';
import { InvalidInputError } from '../../core/errors.ts';
import type { Task } from '#lib/shared/domain/types.ts';
import { epic, task, pick } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const tasksOperations: Operation[] = [
	defineOperation({
		name: 'create_task',
		method: 'POST',
		path: '/epics/{epic}/tasks',
		tag: 'Tasks',
		summary: 'Create a task in an epic',
		input: createTaskSchema.extend({ epic }),
		successStatus: 201,
		run: (app, input, { actor }) => app.tasks.create(input.epic, pick(input, 'epic'), actor)
	}),
	defineOperation({
		name: 'get_task',
		method: 'GET',
		path: '/tasks/{task}',
		tag: 'Tasks',
		summary: 'Get a task with its epic and specs',
		input: z.object({ task }),
		run: (app, { task }) => app.tasks.detail(task)
	}),
	defineOperation({
		name: 'update_task',
		method: 'PATCH',
		path: '/tasks/{task}',
		tag: 'Tasks',
		summary: 'Update a task, or cancel, restore, block and unblock it',
		description:
			'Also cancels, restores, blocks and unblocks (`cancelled`, `blocked` with a reason); an agent cannot unblock (403). See how_to overview.',
		input: updateTaskSchema.extend({
			task,
			cancelled: z.boolean().optional(),
			cancelReason: cancelTaskSchema.shape.reason,
			blocked: z.boolean().optional(),
			blockReason: blockTaskSchema.shape.reason
		}),
		run: async (
			app,
			{ task, cancelled, cancelReason, blocked, blockReason, ...fields },
			{ actor }
		) => {
			if (cancelReason !== undefined && cancelled !== true)
				throw new InvalidInputError('cancelReason needs cancelled: true');
			if (blockReason !== undefined && blocked !== true)
				throw new InvalidInputError('blockReason needs blocked: true');
			if (cancelled === true && blocked === true)
				throw new InvalidInputError('A task cannot be cancelled and blocked in one call');
			if (blocked === false) await app.tasks.unblock(task, actor);
			const hasFields = Object.keys(fields).length > 0;
			let result: Task;
			if (cancelled === undefined) {
				result =
					hasFields || blocked === undefined
						? await app.tasks.update(task, fields, actor)
						: await app.tasks.get(task);
			} else {
				if (cancelled === false) await app.tasks.restore(task, actor);
				else if (fields.stages) {
					const current = await app.tasks.get(task);
					throw new InvalidInputError(`Task ${current.key} is cancelled; restore it first`);
				}
				if (hasFields) await app.tasks.update(task, fields, actor);
				result = cancelled
					? await app.tasks.cancel(task, { reason: cancelReason }, actor)
					: await app.tasks.get(task);
			}
			return blocked ? await app.tasks.block(task, { reason: blockReason }, actor) : result;
		}
	}),
	defineOperation({
		name: 'set_task_stage_status',
		method: 'PUT',
		path: '/tasks/{task}/stages/{stage}',
		tag: 'Tasks',
		summary: 'Move a task to todo, in_progress or done in one stage (dev, test, deploy)',
		description:
			"The main progress signal. Stage order and blocked tasks are enforced (409 task_blocked); in_progress claims an unassigned task, and `claimedBy` shows another agent's claim.",
		input: setStageStatusSchema.extend({ task, stage: stageSchema, status: workStatusSchema }),
		run: async (app, { task, ...input }, { actor }) => {
			const updated = await app.tasks.setStage(task, input, actor);
			return input.status === 'in_progress' ? await app.tasks.claim(updated, actor) : updated;
		}
	}),
	defineOperation({
		name: 'move_task',
		mcp: { excluded: true },
		method: 'POST',
		path: '/tasks/{task}/move',
		tag: 'Tasks',
		summary: 'Move a task on the board: change a stage status and/or reorder it',
		description:
			'Send stage + status to change column, and beforeTask (or null for last) to set its place in the order.',
		input: moveTaskSchema.extend({ task }),
		run: (app, { task, ...input }, { actor }) => app.tasks.move(task, input, actor)
	}),
	defineOperation({
		name: 'delete_task',
		method: 'DELETE',
		path: '/tasks/{task}',
		tag: 'Tasks',
		summary: 'Delete a task and its specs',
		input: z.object({ task }),
		run: async (app, { task }, { actor }) => {
			await app.tasks.delete(task, actor);
			return { deleted: true };
		}
	})
];
