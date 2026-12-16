import { sql } from 'drizzle-orm';
import {
	check,
	doublePrecision,
	index,
	integer,
	pgTable,
	real,
	text,
	uniqueIndex
} from 'drizzle-orm/pg-core';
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
		color: text(),
		size: text(),
		version: integer().notNull().default(1),
		x: doublePrecision().notNull(),
		y: doublePrecision().notNull(),
		width: real(),
		height: real(),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [
		uniqueIndex('board_items_user_task')
			.on(t.userId, t.version, t.taskId)
			.where(sql`${t.userId} IS NOT NULL AND ${t.taskId} IS NOT NULL`),
		uniqueIndex('board_items_team_task')
			.on(t.teamId, t.version, t.taskId)
			.where(sql`${t.teamId} IS NOT NULL AND ${t.taskId} IS NOT NULL`),
		index('board_items_task').on(t.taskId),
		check('board_items_owner_check', sql`(${t.userId} IS NULL) <> (${t.teamId} IS NULL)`),
		check('board_items_kind_check', sql`${t.kind} IN ('task', 'text', 'stamp')`),
		check(
			'board_items_task_check',
			sql`(${t.kind} = 'task') = (${t.taskId} IS NOT NULL) AND (${t.kind} IN ('text', 'stamp')) = (${t.text} IS NOT NULL)`
		),
		check(
			'board_items_size_check',
			sql`${t.size} IS NULL OR (${t.kind} = 'stamp' AND ${t.size} IN ('s', 'm', 'l', 'xl'))`
		),
		check(
			'board_items_color_check',
			sql`(${t.kind} = 'stamp') = (${t.color} IS NOT NULL) AND (${t.color} IS NULL OR ${t.color} IN ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet'))`
		)
	]
);

export const boardStamps = pgTable(
	'board_stamps',
	{
		id: text().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		label: text().notNull(),
		color: text().notNull(),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		uniqueIndex('board_stamps_user_stamp').on(t.userId, t.label, t.color),
		check(
			'board_stamps_color_check',
			sql`${t.color} IN ('gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet')`
		),
		check('board_stamps_label_check', sql`char_length(${t.label}) BETWEEN 1 AND 32`)
	]
);

export const boardViews = pgTable(
	'board_views',
	{
		id: text().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		teamId: text('team_id').references(() => teams.id, { onDelete: 'cascade' }),
		x: doublePrecision().notNull(),
		y: doublePrecision().notNull(),
		zoom: doublePrecision().notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [
		uniqueIndex('board_views_personal')
			.on(t.userId)
			.where(sql`${t.teamId} IS NULL`),
		uniqueIndex('board_views_team')
			.on(t.userId, t.teamId)
			.where(sql`${t.teamId} IS NOT NULL`),
		check('board_views_zoom_check', sql`${t.zoom} > 0`)
	]
);

export const boardVersions = pgTable(
	'board_versions',
	{
		id: text().primaryKey(),
		userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
		teamId: text('team_id').references(() => teams.id, { onDelete: 'cascade' }),
		number: integer().notNull(),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		uniqueIndex('board_versions_user_number').on(t.userId, t.number),
		uniqueIndex('board_versions_team_number').on(t.teamId, t.number),
		check('board_versions_owner_check', sql`(${t.userId} IS NULL) <> (${t.teamId} IS NULL)`)
	]
);
