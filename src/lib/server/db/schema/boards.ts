import { sql } from 'drizzle-orm';
import { check, doublePrecision, index, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { teams, users } from './identity.ts';
import { tasks } from './planning.ts';

export const boardItems = pgTable(
	'board_items',
	{
		id: text().primaryKey(),
		userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
		teamId: text('team_id').references(() => teams.id, { onDelete: 'cascade' }),
		kind: text().notNull(),
		taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
		text: text(),
		x: doublePrecision().notNull(),
		y: doublePrecision().notNull(),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [
		uniqueIndex('board_items_user_task')
			.on(t.userId, t.taskId)
			.where(sql`${t.userId} IS NOT NULL AND ${t.taskId} IS NOT NULL`),
		uniqueIndex('board_items_team_task')
			.on(t.teamId, t.taskId)
			.where(sql`${t.teamId} IS NOT NULL AND ${t.taskId} IS NOT NULL`),
		index('board_items_task').on(t.taskId),
		check('board_items_owner_check', sql`(${t.userId} IS NULL) <> (${t.teamId} IS NULL)`),
		check('board_items_kind_check', sql`${t.kind} IN ('task', 'text')`),
		check(
			'board_items_task_check',
			sql`(${t.kind} = 'task') = (${t.taskId} IS NOT NULL) AND (${t.kind} = 'text') = (${t.text} IS NOT NULL)`
		)
	]
);
