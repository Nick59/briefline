import { index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './identity.ts';
import { tasks } from './planning.ts';

export const taskReminders = pgTable(
	'task_reminders',
	{
		id: text().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		taskId: text('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		remindAt: text('remind_at').notNull(),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		uniqueIndex('task_reminders_user_task').on(t.userId, t.taskId),
		index('task_reminders_user_remind_at').on(t.userId, t.remindAt)
	]
);
