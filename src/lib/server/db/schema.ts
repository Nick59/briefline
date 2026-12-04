import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core';

// Timestamps are app-generated ISO strings, flags are 0/1 integers and JSON is stored as text,
// so the repositories keep the values they had on SQLite. `ord` columns give rows a stable
// insertion order where the SQLite code relied on rowid.

export const users = pgTable(
	'users',
	{
		id: text().primaryKey(),
		email: text(),
		name: text().notNull(),
		passwordHash: text('password_hash'),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		uniqueIndex('users_email')
			.on(sql`lower(${t.email})`)
			.where(sql`${t.email} IS NOT NULL`),
		check(
			'users_name_check',
			sql`char_length(${t.name}) BETWEEN 1 AND 60 AND position(':' in ${t.name}) = 0`
		)
	]
);

export const teams = pgTable('teams', {
	id: text().primaryKey(),
	name: text().notNull(),
	isPersonal: integer('is_personal').notNull().default(0),
	createdAt: text('created_at').notNull()
});

export const teamMembers = pgTable(
	'team_members',
	{
		teamId: text('team_id')
			.notNull()
			.references(() => teams.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		role: text().notNull(),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.teamId, t.userId] }),
		index('team_members_user').on(t.userId),
		check('team_members_role_check', sql`${t.role} IN ('owner', 'member')`)
	]
);

export const teamInvites = pgTable(
	'team_invites',
	{
		tokenHash: text('token_hash').primaryKey(),
		teamId: text('team_id')
			.notNull()
			.references(() => teams.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: text('expires_at').notNull(),
		maxUses: integer('max_uses'),
		uses: integer().notNull().default(0),
		revokedAt: text('revoked_at'),
		createdAt: text('created_at').notNull()
	},
	(t) => [index('team_invites_team').on(t.teamId)]
);

export const loginSessions = pgTable(
	'login_sessions',
	{
		tokenHash: text('token_hash').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: text('expires_at').notNull(),
		createdAt: text('created_at').notNull()
	},
	(t) => [index('login_sessions_user').on(t.userId)]
);

export const emailTokens = pgTable(
	'email_tokens',
	{
		tokenHash: text('token_hash').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		kind: text().notNull(),
		expiresAt: text('expires_at').notNull(),
		usedAt: text('used_at'),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		index('email_tokens_user').on(t.userId, t.kind),
		check('email_tokens_kind_check', sql`${t.kind} IN ('reset')`)
	]
);

export const signupTokens = pgTable(
	'signup_tokens',
	{
		tokenHash: text('token_hash').primaryKey(),
		email: text().notNull(),
		next: text().notNull(),
		expiresAt: text('expires_at').notNull(),
		usedAt: text('used_at'),
		createdAt: text('created_at').notNull()
	},
	(t) => [index('signup_tokens_email').on(t.email)]
);

export const userIdentities = pgTable(
	'user_identities',
	{
		issuer: text().notNull(),
		subject: text().notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.issuer, t.subject] }),
		index('user_identities_user').on(t.userId)
	]
);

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

export const userProfile = pgTable('user_profile', {
	userId: text('user_id')
		.primaryKey()
		.references(() => users.id, { onDelete: 'cascade' }),
	role: text().notNull(),
	roleOther: text('role_other'),
	codingLevel: text('coding_level').notNull(),
	language: text(),
	updatedAt: text('updated_at').notNull()
});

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

export const oauthClients = pgTable('oauth_clients', {
	id: text().primaryKey(),
	clientName: text('client_name').notNull(),
	redirectUris: text('redirect_uris').notNull(),
	createdAt: text('created_at').notNull()
});

export const oauthCodes = pgTable('oauth_codes', {
	codeHash: text('code_hash').primaryKey(),
	clientId: text('client_id')
		.notNull()
		.references(() => oauthClients.id, { onDelete: 'cascade' }),
	userId: text('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	redirectUri: text('redirect_uri').notNull(),
	codeChallenge: text('code_challenge').notNull(),
	resource: text().notNull(),
	expiresAt: text('expires_at').notNull(),
	usedAt: text('used_at'),
	grantId: text('grant_id')
});

export const oauthTokens = pgTable(
	'oauth_tokens',
	{
		tokenHash: text('token_hash').primaryKey(),
		kind: text().notNull(),
		grantId: text('grant_id').notNull(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		clientId: text('client_id')
			.notNull()
			.references(() => oauthClients.id, { onDelete: 'cascade' }),
		resource: text().notNull(),
		expiresAt: text('expires_at').notNull(),
		usedAt: text('used_at'),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		index('oauth_tokens_grant').on(t.grantId),
		index('oauth_tokens_user').on(t.userId),
		check('oauth_tokens_kind_check', sql`${t.kind} IN ('access', 'refresh')`)
	]
);
