import { one, run, type Db } from '../../db/connection.ts';

export interface UserRecord {
	id: string;
	email: string | null;
	name: string;
	passwordHash: string | null;
	/** Null for a pending account that only has a signup link. */
	activatedAt: string | null;
	createdAt: string;
}

interface UserRow {
	id: string;
	email: string | null;
	name: string;
	password_hash: string | null;
	activated_at: string | null;
	created_at: string;
}

const toUser = (row: UserRow): UserRecord => ({
	id: row.id,
	email: row.email,
	name: row.name,
	passwordHash: row.password_hash,
	activatedAt: row.activated_at,
	createdAt: row.created_at
});

export type TokenKind = 'reset' | 'signup';

export interface LiveToken {
	userId: string;
	next: string | null;
}

/** Account rows are looked up by id or email, never through a viewer: they are how a viewer is found. */
export class UserRepository {
	constructor(private readonly db: Db) {}

	async insert(user: UserRecord): Promise<void> {
		await run(
			this.db,
			`INSERT INTO users (id, email, name, password_hash, activated_at, created_at)
			 VALUES (:id, :email, :name, :passwordHash, :activatedAt, :createdAt)`,
			{ ...user }
		);
	}

	async countActive(): Promise<number> {
		return (await one<{ n: number }>(
			this.db,
			'SELECT COUNT(*) AS n FROM users WHERE activated_at IS NOT NULL'
		))!.n;
	}

	async activate(id: string, name: string, at: string): Promise<void> {
		await run(this.db, 'UPDATE users SET activated_at = :at, name = :name WHERE id = :id', {
			id,
			name,
			at
		});
	}

	async find(id: string): Promise<UserRecord | undefined> {
		const row = await one<UserRow>(this.db, 'SELECT * FROM users WHERE id = :id', { id });
		return row && toUser(row);
	}

	async findByEmail(email: string): Promise<UserRecord | undefined> {
		const row = await one<UserRow>(
			this.db,
			'SELECT * FROM users WHERE lower(email) = lower(:email)',
			{
				email
			}
		);
		return row && toUser(row);
	}

	async findByIdentity(issuer: string, subject: string): Promise<UserRecord | undefined> {
		const row = await one<UserRow>(
			this.db,
			`SELECT u.* FROM users u JOIN user_identities i ON i.user_id = u.id
			 WHERE i.issuer = :issuer AND i.subject = :subject`,
			{ issuer, subject }
		);
		return row && toUser(row);
	}

	async insertIdentity(issuer: string, subject: string, userId: string, at: string): Promise<void> {
		await run(
			this.db,
			`INSERT INTO user_identities (issuer, subject, user_id, created_at)
			 VALUES (:issuer, :subject, :userId, :at)`,
			{ issuer, subject, userId, at }
		);
	}

	async setName(id: string, name: string): Promise<void> {
		await run(this.db, 'UPDATE users SET name = :name WHERE id = :id', { id, name });
	}

	async setPassword(id: string, passwordHash: string): Promise<void> {
		await run(this.db, 'UPDATE users SET password_hash = :passwordHash WHERE id = :id', {
			id,
			passwordHash
		});
	}

	async insertToken(
		hash: string,
		userId: string,
		kind: TokenKind,
		expiresAt: string,
		createdAt: string,
		next: string | null = null
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO email_tokens (token_hash, user_id, kind, next, expires_at, created_at)
			 VALUES (:hash, :userId, :kind, :next, :expiresAt, :createdAt)`,
			{ hash, userId, kind, next, expiresAt, createdAt }
		);
	}

	/** Marks the token used and returns it; null when it is unknown, used or expired. */
	async consumeToken(hash: string, kind: TokenKind, now: string): Promise<LiveToken | null> {
		const row = await one<{ user_id: string; next: string | null }>(
			this.db,
			`UPDATE email_tokens SET used_at = :now
			 WHERE token_hash = :hash AND kind = :kind AND used_at IS NULL AND expires_at > :now
			 RETURNING user_id, next`,
			{ hash, kind, now }
		);
		return row ? { userId: row.user_id, next: row.next } : null;
	}

	/** Reads a live token without using it up. */
	async peekToken(hash: string, kind: TokenKind, now: string): Promise<LiveToken | null> {
		const row = await one<{ user_id: string; next: string | null }>(
			this.db,
			`SELECT user_id, next FROM email_tokens
			 WHERE token_hash = :hash AND kind = :kind AND used_at IS NULL AND expires_at > :now`,
			{ hash, kind, now }
		);
		return row ? { userId: row.user_id, next: row.next } : null;
	}

	async deleteTokens(userId: string, kind: TokenKind): Promise<void> {
		await run(this.db, 'DELETE FROM email_tokens WHERE user_id = :userId AND kind = :kind', {
			userId,
			kind
		});
	}

	async expireTokens(userId: string, kind: TokenKind, now: string): Promise<void> {
		await run(
			this.db,
			'UPDATE email_tokens SET used_at = :now WHERE user_id = :userId AND kind = :kind AND used_at IS NULL',
			{ userId, kind, now }
		);
	}

	async purgeTokens(now: string): Promise<void> {
		await run(this.db, 'DELETE FROM email_tokens WHERE expires_at <= :now', { now });
	}

	/** Deletes pending accounts created before the cutoff whose signup link can no longer be used. */
	async purgePending(createdBefore: string, now: string): Promise<void> {
		await run(
			this.db,
			`DELETE FROM users WHERE activated_at IS NULL AND created_at < :createdBefore
			 AND NOT EXISTS (
			   SELECT 1 FROM email_tokens t WHERE t.user_id = users.id AND t.kind = 'signup'
			   AND t.used_at IS NULL AND t.expires_at > :now)`,
			{ createdBefore, now }
		);
	}
}
