import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './identity.ts';
import { projects, epics, tasks } from './planning.ts';

export const activity = pgTable(
	'activity',
	{
		id: text().primaryKey(),
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		epicId: text('epic_id'),
		taskId: text('task_id'),
		/** Null for internal work, which sets `source` instead. */
		actor: text(),
		/** The internal job that made the change, such as `ticket-sync`; never a name a user can pick. */
		source: text(),
		action: text().notNull(),
		message: text().notNull(),
		data: text().notNull().default('{}'),
		seq: integer(),
		sessionId: text('session_id'),
		/** The signed-in user behind the entry, whatever actor name it carries; null for system work. */
		userId: text('user_id'),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		index('activity_project').on(t.projectId, t.createdAt),
		index('activity_epic').on(t.epicId, t.createdAt),
		uniqueIndex('activity_seq').on(t.seq),
		index('activity_session').on(t.sessionId, t.seq)
	]
);

export const activityCounter = pgTable(
	'activity_counter',
	{
		id: integer().primaryKey(),
		value: integer().notNull()
	},
	(t) => [check('activity_counter_id_check', sql`${t.id} = 1`)]
);

export const agentPresence = pgTable(
	'agent_presence',
	{
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		actor: text().notNull(),
		lastSeenAt: text('last_seen_at').notNull(),
		transport: text().notNull()
	},
	(t) => [primaryKey({ columns: [t.userId, t.actor] })]
);

export const agentSessions = pgTable(
	'agent_sessions',
	{
		id: text().primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		actor: text().notNull(),
		clientName: text('client_name'),
		clientVersion: text('client_version'),
		summary: text(),
		repo: text(),
		name: text(),
		role: text(),
		startedAt: text('started_at').notNull(),
		lastSeenAt: text('last_seen_at').notNull(),
		endedAt: text('ended_at')
	},
	(t) => [index('agent_sessions_started').on(t.startedAt)]
);

export const sessionCursors = pgTable('session_cursors', {
	sessionId: text('session_id').primaryKey(),
	seq: integer().notNull()
});

export const inbox = pgTable(
	'inbox',
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity(),
		taskId: text('task_id')
			.unique()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		epicId: text('epic_id')
			.unique()
			.references(() => epics.id, { onDelete: 'cascade' }),
		sinceSeq: integer('since_seq').notNull(),
		lastSeq: integer('last_seq').notNull(),
		flaggedAt: text('flagged_at').notNull()
	},
	(t) => [check('inbox_target_check', sql`(${t.taskId} IS NULL) <> (${t.epicId} IS NULL)`)]
);

export const inboxAcks = pgTable(
	'inbox_acks',
	{
		itemId: integer('item_id')
			.notNull()
			.references(() => inbox.id, { onDelete: 'cascade' }),
		agent: text().notNull(),
		ackedSeq: integer('acked_seq').notNull(),
		ackedAt: text('acked_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.itemId, t.agent] })]
);
