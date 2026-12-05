import { sql } from 'drizzle-orm';
import { check, index, pgTable, text } from 'drizzle-orm/pg-core';
import { users } from './identity.ts';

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
