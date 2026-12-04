import { one, run, type Db } from '../../db/connection.ts';

export interface UserRecord {
	id: string;
	email: string | null;
	name: string;
	passwordHash: string | null;
	createdAt: string;
}

interface UserRow {
	id: string;
	email: string | null;
	name: string;
	password_hash: string | null;
	created_at: string;
}

const toUser = (row: UserRow): UserRecord => ({
	id: row.id,
	email: row.email,
	name: row.name,
	passwordHash: row.password_hash,
	createdAt: row.created_at
});

export type TokenKind = 'reset';

export interface SignupToken {
	email: string;
	next: string;
}

/** Account rows are looked up by id or email, never through a viewer: they are how a viewer is found. */
export class UserRepository {
	constructor(private readonly db: Db) {}

	async insert(user: UserRecord): Promise<void> {
		await run(
			this.db,
			`INSERT INTO users (id, email, name, password_hash, created_at)
			 VALUES (:id, :email, :name, :passwordHash, :createdAt)`,
			{ ...user }
		);
	}

	async count(): Promise<number> {
		return (await one<{ n: number }>(this.db, 'SELECT COUNT(*) AS n FROM users'))!.n;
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
		createdAt: string
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO email_tokens (token_hash, user_id, kind, expires_at, created_at)
			 VALUES (:hash, :userId, :kind, :expiresAt, :createdAt)`,
			{ hash, userId, kind, expiresAt, createdAt }
		);
	}

	/** Marks the token used and returns its user; null when it is unknown, used or expired. */
	async consumeToken(hash: string, kind: TokenKind, now: string): Promise<string | null> {
		const row = await one<{ user_id: string }>(
			this.db,
			`UPDATE email_tokens SET used_at = :now
			 WHERE token_hash = :hash AND kind = :kind AND used_at IS NULL AND expires_at > :now
			 RETURNING user_id`,
			{ hash, kind, now }
		);
		return row?.user_id ?? null;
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
		await run(this.db, 'DELETE FROM signup_tokens WHERE expires_at <= :now', { now });
	}

	async insertSignupToken(
		hash: string,
		email: string,
		next: string,
		expiresAt: string,
		createdAt: string
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO signup_tokens (token_hash, email, next, expires_at, created_at)
			 VALUES (:hash, :email, :next, :expiresAt, :createdAt)`,
			{ hash, email, next, expiresAt, createdAt }
		);
	}

	/** Reads a live signup token without using it up. */
	async peekSignupToken(hash: string, now: string): Promise<SignupToken | null> {
		const row = await one<SignupToken>(
			this.db,
			`SELECT email, next FROM signup_tokens
			 WHERE token_hash = :hash AND used_at IS NULL AND expires_at > :now`,
			{ hash, now }
		);
		return row ?? null;
	}

	/** Marks the token used and returns it; null when it is unknown, used or expired. */
	async consumeSignupToken(hash: string, now: string): Promise<SignupToken | null> {
		const row = await one<SignupToken>(
			this.db,
			`UPDATE signup_tokens SET used_at = :now
			 WHERE token_hash = :hash AND used_at IS NULL AND expires_at > :now
			 RETURNING email, next`,
			{ hash, now }
		);
		return row ?? null;
	}

	async expireSignupTokens(email: string, now: string): Promise<void> {
		await run(
			this.db,
			`UPDATE signup_tokens SET used_at = :now
			 WHERE lower(email) = lower(:email) AND used_at IS NULL`,
			{ email, now }
		);
	}
}
