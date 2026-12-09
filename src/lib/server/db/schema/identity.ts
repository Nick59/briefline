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
		/** Null while the account only has a mailed signup link: nobody can sign in as it yet. */
		activatedAt: text('activated_at'),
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
		email: text().notNull(),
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
		/** Where a signup link leads after the account is set up. */
		next: text(),
		usedAt: text('used_at'),
		createdAt: text('created_at').notNull()
	},
	(t) => [
		index('email_tokens_user').on(t.userId, t.kind),
		check('email_tokens_kind_check', sql`${t.kind} IN ('reset', 'signup')`)
	]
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
