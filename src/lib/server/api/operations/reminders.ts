import { z } from 'zod';
import { reminderSchema } from '#lib/shared/domain/schemas.ts';
import { task } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const remindersOperations: Operation[] = [
	defineOperation({
		name: 'set_task_reminder',
		method: 'POST',
		path: '/tasks/{task}/reminder',
		tag: 'Reminders',
		summary: 'Set or clear your reminder on a task',
		description:
			'Sets your personal reminder (shown in the Briefline bell), replacing the previous one. `remindAt: null` clears it. Up to a year ahead.',
		input: z.object({ task, remindAt: reminderSchema.shape.remindAt.nullable() }),
		run: async (app, { task, remindAt }) => {
			if (remindAt !== null) return app.reminders.set(task, { remindAt });
			await app.reminders.clear(task);
			return { cleared: true };
		}
	}),
	defineOperation({
		name: 'list_reminders',
		method: 'GET',
		path: '/reminders',
		tag: 'Reminders',
		summary: 'List your task reminders',
		description: 'Your reminders on tasks you can see, soonest first.',
		input: z.object({}),
		run: (app) => app.reminders.list()
	})
];
