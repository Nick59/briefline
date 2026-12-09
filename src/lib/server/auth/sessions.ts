import { createHash, randomBytes } from 'node:crypto';
import { one, run, type Db } from '../db/connection.ts';

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

/** Browser login sessions. Only the token's hash is stored, so a database read cannot sign anyone in. */
export class SessionStore {
	constructor(
		private readonly db: Db,
		private readonly clock: () => number = Date.now
	) {}

	async create(userId: string): Promise<{ token: string; expiresAt: Date }> {
		const token = newToken();
		const expiresAt = new Date(this.clock() + SESSION_TTL_MS);
		await run(
			this.db,
			`INSERT INTO login_sessions (token_hash, user_id, expires_at, created_at)
			 VALUES (:hash, :userId, :expiresAt, :createdAt)`,
			{
				hash: hashToken(token),
				userId,
				expiresAt: expiresAt.toISOString(),
				createdAt: new Date(this.clock()).toISOString()
			}
		);
		return { token, expiresAt };
	}

	/** The user id of an unexpired session, or null. */
	async resolve(token: string | undefined): Promise<string | null> {
		if (!token) return null;
		const row = await one<{ user_id: string }>(
			this.db,
			'SELECT user_id FROM login_sessions WHERE token_hash = :hash AND expires_at > :now',
			{ hash: hashToken(token), now: new Date(this.clock()).toISOString() }
		);
		return row?.user_id ?? null;
	}

	async destroy(token: string): Promise<void> {
		await run(this.db, 'DELETE FROM login_sessions WHERE token_hash = :hash', {
			hash: hashToken(token)
		});
	}

	async destroyAll(userId: string): Promise<void> {
		await run(this.db, 'DELETE FROM login_sessions WHERE user_id = :userId', { userId });
	}

	async purge(): Promise<void> {
		await run(this.db, 'DELETE FROM login_sessions WHERE expires_at <= :now', {
			now: new Date(this.clock()).toISOString()
		});
	}
}
