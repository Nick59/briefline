import { all, fromJson, one, run, type Db } from '../../db/connection.ts';

export interface OAuthClient {
	id: string;
	name: string;
	redirectUris: string[];
	createdAt: string;
}

export interface CodeRecord {
	clientId: string;
	userId: string;
	redirectUri: string;
	codeChallenge: string;
	resource: string;
	expiresAt: string;
}

export interface TokenRecord {
	kind: 'access' | 'refresh';
	grantId: string;
	userId: string;
	clientId: string;
	resource: string;
	expiresAt: string;
	usedAt: string | null;
}

export interface Grant {
	grantId: string;
	clientName: string;
	since: string;
	lastRefreshed: string;
}

interface TokenRow {
	kind: 'access' | 'refresh';
	grant_id: string;
	user_id: string;
	client_id: string;
	resource: string;
	expires_at: string;
	used_at: string | null;
}

const toToken = (row: TokenRow): TokenRecord => ({
	kind: row.kind,
	grantId: row.grant_id,
	userId: row.user_id,
	clientId: row.client_id,
	resource: row.resource,
	expiresAt: row.expires_at,
	usedAt: row.used_at
});

/** OAuth rows are reached by hash or id, never through a viewer: they are how a viewer is found. */
export class OAuthRepository {
	constructor(private readonly db: Db) {}

	async insertClient(client: OAuthClient): Promise<void> {
		await run(
			this.db,
			`INSERT INTO oauth_clients (id, client_name, redirect_uris, created_at)
			 VALUES (:id, :name, :uris, :createdAt)`,
			{
				id: client.id,
				name: client.name,
				uris: JSON.stringify(client.redirectUris),
				createdAt: client.createdAt
			}
		);
	}

	async countClients(): Promise<number> {
		return (await one<{ n: number }>(this.db, 'SELECT COUNT(*) AS n FROM oauth_clients'))!.n;
	}

	async findClient(id: string): Promise<OAuthClient | undefined> {
		const row = await one<{
			id: string;
			client_name: string;
			redirect_uris: string;
			created_at: string;
		}>(this.db, 'SELECT * FROM oauth_clients WHERE id = :id', { id });
		return (
			row && {
				id: row.id,
				name: row.client_name,
				redirectUris: fromJson<string[]>(row.redirect_uris, []),
				createdAt: row.created_at
			}
		);
	}

	async insertCode(hash: string, code: CodeRecord): Promise<void> {
		await run(
			this.db,
			`INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, resource, expires_at)
			 VALUES (:hash, :clientId, :userId, :redirectUri, :codeChallenge, :resource, :expiresAt)`,
			{ hash, ...code }
		);
	}

	/** The row stays, marked used, so a replay can be told from an unknown code. */
	async consumeCode(hash: string, at: string): Promise<CodeRecord | undefined> {
		const row = await one<{
			client_id: string;
			user_id: string;
			redirect_uri: string;
			code_challenge: string;
			resource: string;
			expires_at: string;
		}>(
			this.db,
			'UPDATE oauth_codes SET used_at = :at WHERE code_hash = :hash AND used_at IS NULL RETURNING *',
			{ hash, at }
		);
		return (
			row && {
				clientId: row.client_id,
				userId: row.user_id,
				redirectUri: row.redirect_uri,
				codeChallenge: row.code_challenge,
				resource: row.resource,
				expiresAt: row.expires_at
			}
		);
	}

	async setCodeGrant(hash: string, grantId: string): Promise<void> {
		await run(this.db, 'UPDATE oauth_codes SET grant_id = :grantId WHERE code_hash = :hash', {
			hash,
			grantId
		});
	}

	/** The grant issued from a code that was already used, if any. */
	async grantOfUsedCode(hash: string): Promise<string | undefined> {
		return (
			(
				await one<{ grant_id: string | null }>(
					this.db,
					'SELECT grant_id FROM oauth_codes WHERE code_hash = :hash AND used_at IS NOT NULL',
					{ hash }
				)
			)?.grant_id ?? undefined
		);
	}

	async insertToken(hash: string, token: TokenRecord, createdAt: string): Promise<void> {
		await run(
			this.db,
			`INSERT INTO oauth_tokens (token_hash, kind, grant_id, user_id, client_id, resource, expires_at, created_at)
			 VALUES (:hash, :kind, :grantId, :userId, :clientId, :resource, :expiresAt, :createdAt)`,
			{ hash, ...token, createdAt }
		);
	}

	async findToken(hash: string, kind: 'access' | 'refresh'): Promise<TokenRecord | undefined> {
		const row = await one<TokenRow>(
			this.db,
			'SELECT * FROM oauth_tokens WHERE token_hash = :hash AND kind = :kind',
			{ hash, kind }
		);
		return row && toToken(row);
	}

	/** Locks the row, so two refreshes with one token cannot both succeed. */
	async lockRefresh(hash: string): Promise<TokenRecord | undefined> {
		const row = await one<TokenRow>(
			this.db,
			`SELECT * FROM oauth_tokens WHERE token_hash = :hash AND kind = 'refresh' FOR UPDATE`,
			{ hash }
		);
		return row && toToken(row);
	}

	async markUsed(hash: string, at: string): Promise<void> {
		await run(this.db, 'UPDATE oauth_tokens SET used_at = :at WHERE token_hash = :hash', {
			hash,
			at
		});
	}

	/** Revoking any token of a grant ends the whole grant. */
	async deleteGrant(grantId: string): Promise<number> {
		return (await run(this.db, 'DELETE FROM oauth_tokens WHERE grant_id = :grantId', { grantId }))
			.changes;
	}

	async grantOfToken(hash: string): Promise<string | undefined> {
		return (
			await one<{ grant_id: string }>(
				this.db,
				'SELECT grant_id FROM oauth_tokens WHERE token_hash = :hash',
				{ hash }
			)
		)?.grant_id;
	}

	async grantsOf(userId: string): Promise<Grant[]> {
		const rows = await all<{
			grant_id: string;
			client_name: string;
			since: string;
			last_refreshed: string;
		}>(
			this.db,
			`SELECT t.grant_id, c.client_name, MIN(t.created_at) AS since, MAX(t.created_at) AS last_refreshed
			 FROM oauth_tokens t JOIN oauth_clients c ON c.id = t.client_id
			 WHERE t.user_id = :userId GROUP BY t.grant_id, c.client_name ORDER BY since DESC`,
			{ userId }
		);
		return rows.map((row) => ({
			grantId: row.grant_id,
			clientName: row.client_name,
			since: row.since,
			lastRefreshed: row.last_refreshed
		}));
	}

	async deleteGrantOf(userId: string, grantId: string): Promise<void> {
		await run(this.db, 'DELETE FROM oauth_tokens WHERE grant_id = :grantId AND user_id = :userId', {
			grantId,
			userId
		});
	}

	async deleteAllOf(userId: string): Promise<void> {
		await run(this.db, 'DELETE FROM oauth_tokens WHERE user_id = :userId', { userId });
	}

	async sweep(now: string, clientCutoff: string): Promise<void> {
		await run(this.db, 'DELETE FROM oauth_codes WHERE expires_at <= :now', { now });
		await run(this.db, 'DELETE FROM oauth_tokens WHERE expires_at <= :now', { now });
		await run(
			this.db,
			`DELETE FROM oauth_clients c WHERE c.created_at < :cutoff
			 AND NOT EXISTS (SELECT 1 FROM oauth_tokens t WHERE t.client_id = c.id)`,
			{ cutoff: clientCutoff }
		);
	}
}
