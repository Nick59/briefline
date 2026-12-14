import { z } from 'zod';
import { taskCommentSchema } from '#lib/shared/domain/schemas.ts';
import { task, comment, pick } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const commentsOperations: Operation[] = [
	defineOperation({
		name: 'add_task_comment',
		method: 'POST',
		path: '/tasks/{task}/comments',
		tag: 'Comments',
		summary: 'Comment on a task',
		description:
			'Adds a markdown comment to the task. Agents use it to record findings, decisions or blockers while they work; people comment too, so read and act on their comments (get_task).',
		input: taskCommentSchema.extend({ task }),
		successStatus: 201,
		run: (app, input, { actor }) => app.comments.add(input.task, pick(input, 'task'), actor)
	}),
	defineOperation({
		name: 'update_task_comment',
		method: 'PATCH',
		path: '/task-comments/{comment}',
		tag: 'Comments',
		summary: 'Edit a task comment',
		description:
			"Agents can only edit their own comments, never a person's (403 forbidden otherwise).",
		input: taskCommentSchema.extend({ comment }),
		run: (app, input, { actor }) =>
			app.comments.update(input.comment, pick(input, 'comment'), actor)
	}),
	defineOperation({
		name: 'delete_task_comment',
		method: 'DELETE',
		path: '/task-comments/{comment}',
		tag: 'Comments',
		summary: 'Delete a task comment',
		description:
			"Agents can only delete their own comments, never a person's (403 forbidden otherwise).",
		input: z.object({ comment }),
		run: async (app, { comment }, { actor }) => {
			await app.comments.delete(comment, actor);
			return { deleted: true };
		}
	})
];
