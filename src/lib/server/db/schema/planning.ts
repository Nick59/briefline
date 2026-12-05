import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text } from 'drizzle-orm/pg-core';
import { users, teams } from './identity.ts';
import { ticketingConnections } from './ticketing.ts';

export const projects = pgTable(
	'projects',
	{
		id: text().primaryKey(),
		teamId: text('team_id')
			.notNull()
			.references(() => teams.id, { onDelete: 'restrict' }),
		key: text().notNull().unique(),
		name: text().notNull(),
		description: text().notNull().default(''),
		ticketing: text(),
		epicSeq: integer('epic_seq').notNull().default(0),
		taskSeq: integer('task_seq').notNull().default(0),
		ticketingConnectionId: text('ticketing_connection_id').references(
			() => ticketingConnections.id,
			{ onDelete: 'restrict' }
		),
		ticketingTarget: text('ticketing_target').notNull().default('{}'),
		statusMapping: text('status_mapping').notNull().default('{}'),
		ticketingAutoSync: integer('ticketing_auto_sync').notNull().default(1),
		position: integer().notNull().default(0),
		ticketingAutoPull: integer('ticketing_auto_pull').notNull().default(0),
		ticketingPullMinutes: integer('ticketing_pull_minutes').notNull().default(10),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [
		index('projects_ticketing_connection').on(t.ticketingConnectionId),
		index('projects_team').on(t.teamId)
	]
);

export const epics = pgTable(
	'epics',
	{
		id: text().primaryKey(),
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		key: text().notNull().unique(),
		title: text().notNull(),
		summary: text().notNull().default(''),
		externalRef: text('external_ref'),
		targetDate: text('target_date'),
		position: integer().notNull().default(0),
		specsApprovedAt: text('specs_approved_at'),
		specsApprovedByUserId: text('specs_approved_by_user_id').references(() => users.id, {
			onDelete: 'set null'
		}),
		specsApprovedByAgent: text('specs_approved_by_agent'),
		specsApprovedBySource: text('specs_approved_by_source'),
		archivedAt: text('archived_at'),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [index('epics_project').on(t.projectId, t.position)]
);

export const tasks = pgTable(
	'tasks',
	{
		id: text().primaryKey(),
		epicId: text('epic_id')
			.notNull()
			.references(() => epics.id, { onDelete: 'cascade' }),
		key: text().notNull().unique(),
		title: text().notNull(),
		description: text().notNull().default(''),
		summary: text().notNull().default(''),
		priority: text().notNull().default('medium'),
		assignee: text(),
		devStatus: text('dev_status').notNull().default('todo'),
		testStatus: text('test_status').notNull().default('todo'),
		deployStatus: text('deploy_status').notNull().default('todo'),
		externalRef: text('external_ref'),
		position: integer().notNull(),
		cancelledAt: text('cancelled_at'),
		blockedAt: text('blocked_at'),
		blockedByUserId: text('blocked_by_user_id').references(() => users.id, {
			onDelete: 'set null'
		}),
		blockedByAgent: text('blocked_by_agent'),
		blockReason: text('block_reason'),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [index('tasks_epic').on(t.epicId, t.position)]
);

export const specs = pgTable(
	'specs',
	{
		id: text().primaryKey(),
		epicId: text('epic_id').references(() => epics.id, { onDelete: 'cascade' }),
		projectId: text('project_id').references(() => projects.id, { onDelete: 'cascade' }),
		taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
		title: text().notNull(),
		kind: text().notNull().default('spec'),
		content: text().notNull().default(''),
		brief: text(),
		position: integer().notNull(),
		viewedAt: text('viewed_at'),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [
		index('specs_owner').on(t.epicId, t.taskId, t.position),
		index('specs_project').on(t.projectId, t.position),
		check('specs_owner_check', sql`${t.epicId} IS NOT NULL OR ${t.projectId} IS NOT NULL`)
	]
);

export const specVersions = pgTable(
	'spec_versions',
	{
		id: integer().primaryKey().generatedAlwaysAsIdentity(),
		specId: text('spec_id')
			.notNull()
			.references(() => specs.id, { onDelete: 'cascade' }),
		title: text().notNull(),
		content: text().notNull(),
		createdAt: text('created_at').notNull()
	},
	(t) => [index('spec_versions_spec').on(t.specId, t.id)]
);

export const epicQuestions = pgTable(
	'epic_questions',
	{
		id: text().primaryKey(),
		epicId: text('epic_id')
			.notNull()
			.references(() => epics.id, { onDelete: 'cascade' }),
		position: integer().notNull(),
		question: text().notNull(),
		context: text(),
		options: text(),
		status: text().notNull().default('open'),
		answer: text(),
		askedByUserId: text('asked_by_user_id').references(() => users.id, { onDelete: 'set null' }),
		askedByAgent: text('asked_by_agent'),
		answeredByUserId: text('answered_by_user_id').references(() => users.id, {
			onDelete: 'set null'
		}),
		answeredByAgent: text('answered_by_agent'),
		createdAt: text('created_at').notNull(),
		answeredAt: text('answered_at')
	},
	(t) => [index('epic_questions_epic').on(t.epicId, t.position)]
);

export const questionMessages = pgTable(
	'question_messages',
	{
		id: text().primaryKey(),
		questionId: text('question_id')
			.notNull()
			.references(() => epicQuestions.id, { onDelete: 'cascade' }),
		authorUserId: text('author_user_id').references(() => users.id, { onDelete: 'set null' }),
		authorAgent: text('author_agent'),
		body: text().notNull(),
		ord: integer().notNull().generatedAlwaysAsIdentity(),
		createdAt: text('created_at').notNull()
	},
	(t) => [index('question_messages_question').on(t.questionId, t.createdAt)]
);

export const taskComments = pgTable(
	'task_comments',
	{
		id: text().primaryKey(),
		taskId: text('task_id')
			.notNull()
			.references(() => tasks.id, { onDelete: 'cascade' }),
		/** The only link that confers rights on a comment; names never do. */
		authorUserId: text('author_user_id').references(() => users.id, { onDelete: 'set null' }),
		/** The agent label (`repo:name`) when an agent wrote it for `authorUserId`; display only. */
		agentLabel: text('agent_label'),
		/** The external author's name for content pulled from a tracker; a label, never matched against users. */
		authorNickname: text('author_nickname'),
		source: text(),
		authorKind: text('author_kind').notNull().default('agent'),
		body: text().notNull(),
		ord: integer().notNull().generatedAlwaysAsIdentity(),
		createdAt: text('created_at').notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [index('task_comments_task').on(t.taskId, t.createdAt)]
);

export const attachments = pgTable(
	'attachments',
	{
		id: text().primaryKey(),
		projectId: text('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
		specId: text('spec_id').references(() => specs.id, { onDelete: 'cascade' }),
		filename: text().notNull(),
		mime: text().notNull(),
		size: integer().notNull(),
		sha256: text().notNull(),
		uploadedByUserId: text('uploaded_by_user_id').references(() => users.id, {
			onDelete: 'set null'
		}),
		uploadedByAgent: text('uploaded_by_agent'),
		ord: integer().notNull().generatedAlwaysAsIdentity(),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		index('attachments_project').on(t.projectId),
		index('attachments_task').on(t.taskId),
		index('attachments_spec').on(t.specId)
	]
);
