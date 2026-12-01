import { all, one, run, type Db } from '../../db/connection.ts';

export interface UserRecord {
	id: string;
	email: string | null;
	emailVerifiedAt: string | null;
	name: string;
	passwordHash: string | null;
	createdAt: string;
}

interface UserRow {
	id: string;
	email: string | null;
	email_verified_at: string | null;
	name: string;
	password_hash: string | null;
	created_at: string;
}

const toUser = (row: UserRow): UserRecord => ({
	id: row.id,
	email: row.email,
	emailVerifiedAt: row.email_verified_at,
	name: row.name,
	passwordHash: row.password_hash,
	createdAt: row.created_at
});

export type TokenKind = 'verify' | 'reset';

/** Account rows are looked up by id or email, never through a viewer: they are how a viewer is found. */
export class UserRepository {
	constructor(private readonly db: Db) {}

	async insert(user: UserRecord): Promise<void> {
		await run(
			this.db,
			`INSERT INTO users (id, email, email_verified_at, name, password_hash, created_at)
			 VALUES (:id, :email, :emailVerifiedAt, :name, :passwordHash, :createdAt)`,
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

	async clearPassword(id: string): Promise<void> {
		await run(this.db, 'UPDATE users SET password_hash = NULL WHERE id = :id', { id });
	}

	async setName(id: string, name: string): Promise<void> {
		await run(this.db, 'UPDATE users SET name = :name WHERE id = :id', { id, name });
	}

	async markVerified(id: string, at: string): Promise<void> {
		await run(
			this.db,
			'UPDATE users SET email_verified_at = COALESCE(email_verified_at, :at) WHERE id = :id',
			{ id, at }
		);
	}

	async setPassword(id: string, passwordHash: string): Promise<void> {
		await run(this.db, 'UPDATE users SET password_hash = :passwordHash WHERE id = :id', {
			id,
			passwordHash
		});
	}

	/** Removes an account together with its personal team and that team's projects. */
	async deleteWithPersonalTeam(id: string): Promise<void> {
		const teams = await all<{ id: string }>(
			this.db,
			`SELECT t.id FROM team_members m JOIN teams t ON t.id = m.team_id
			 WHERE m.user_id = :id AND t.is_personal = 1`,
			{ id }
		);
		for (const team of teams) {
			await run(this.db, 'DELETE FROM projects WHERE team_id = :team', { team: team.id });
			await run(this.db, 'DELETE FROM ticketing_connections WHERE team_id = :team', {
				team: team.id
			});
			await run(this.db, 'DELETE FROM teams WHERE id = :team', { team: team.id });
		}
		await run(this.db, 'DELETE FROM users WHERE id = :id', { id });
	}

	async unverifiedBefore(cutoff: string): Promise<string[]> {
		return (
			await all<{ id: string }>(
				this.db,
				'SELECT id FROM users WHERE email_verified_at IS NULL AND email IS NOT NULL AND created_at < :cutoff',
				{ cutoff }
			)
		).map((row) => row.id);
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

	async expireAllTokens(userId: string, now: string): Promise<void> {
		await run(
			this.db,
			'UPDATE email_tokens SET used_at = :now WHERE user_id = :userId AND used_at IS NULL',
			{ userId, now }
		);
	}

	async purgeTokens(now: string): Promise<void> {
		await run(this.db, 'DELETE FROM email_tokens WHERE expires_at <= :now', { now });
	}
}
