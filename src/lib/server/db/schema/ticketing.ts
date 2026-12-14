import { index, integer, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { teams } from './identity.ts';
import { projects, tasks } from './planning.ts';

export const ticketingConnections = pgTable('ticketing_connections', {
	id: text().primaryKey(),
	teamId: text('team_id')
		.notNull()
		.references(() => teams.id, { onDelete: 'restrict' }),
	name: text().notNull(),
	provider: text().notNull(),
	settings: text().notNull().default('{}'),
	secretCiphertext: text('secret_ciphertext'),
	headersCiphertext: text('headers_ciphertext'),
	createdAt: text('created_at').notNull(),
	updatedAt: text('updated_at').notNull()
});

export const teamTicketing = pgTable(
	'team_ticketing',
	{
		teamId: text('team_id')
			.primaryKey()
			.references(() => teams.id, { onDelete: 'cascade' }),
		connectionId: text('connection_id')
			.notNull()
			.references(() => ticketingConnections.id, { onDelete: 'restrict' }),
		target: text().notNull().default('{}'),
		statusMapping: text('status_mapping').notNull().default('{}'),
		autoSync: integer('auto_sync').notNull().default(1),
		autoPull: integer('auto_pull').notNull().default(0),
		pullMinutes: integer('pull_minutes').notNull().default(10),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [index('team_ticketing_connection').on(t.connectionId)]
);

export const syncJobs = pgTable(
	'sync_jobs',
	{
		id: text().primaryKey(),
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		epicId: text('epic_id'),
		taskId: text('task_id'),
		provider: text().notNull(),
		operation: text().notNull(),
		payload: text().notNull().default('{}'),
		status: text().notNull().default('pending'),
		attempts: integer().notNull().default(0),
		lastError: text('last_error'),
		message: text(),
		ord: integer().notNull().generatedAlwaysAsIdentity(),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [
		index('sync_jobs_status').on(t.status, t.createdAt),
		index('sync_jobs_epic').on(t.epicId, t.createdAt)
	]
);

export const ticketComments = pgTable(
	'ticket_comments',
	{
		commentId: text('comment_id').notNull(),
		connectionId: text('connection_id')
			.notNull()
			.references(() => ticketingConnections.id, { onDelete: 'cascade' }),
		ticketKey: text('ticket_key').notNull(),
		remoteId: text('remote_id').notNull()
	},
	(t) => [primaryKey({ columns: [t.commentId, t.connectionId, t.ticketKey] })]
);

export const ticketDescriptionHashes = pgTable(
	'ticket_description_hashes',
	{
		taskId: text('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		connectionId: text('connection_id')
			.notNull()
			.references(() => ticketingConnections.id, { onDelete: 'cascade' }),
		ticketKey: text('ticket_key').notNull(),
		hash: text().notNull()
	},
	(t) => [primaryKey({ columns: [t.taskId, t.connectionId, t.ticketKey] })]
);
