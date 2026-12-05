import { z } from 'zod';
import { hashToken, newToken } from '../../auth/sessions.ts';
import { LoginThrottle } from '../../auth/throttle.ts';
import { currentViewer, type Viewer } from '../../core/viewer.ts';
import { newId } from '../../core/ids.ts';
import type { SecretBox } from '../../crypto/secrets.ts';
import { transaction, type Db } from '../../db/connection.ts';
import { isMetadataDocumentId, sealClient, storedClientId, unsealClient } from './client-id.ts';
import { ClientMetadataCache } from './client-metadata.ts';
import { isChallenge, verifyS256 } from './pkce.ts';
import { redirectUriMatches, redirectUriProblem } from './redirect-uri.ts';
import type { Grant, OAuthClient, OAuthRepository, TokenRecord } from './repository.ts';

export const SCOPE = 'mcp';
export const CODE_TTL_MS = 60_000;
export const ACCESS_TTL_MS = 60 * 60_000;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;

/** The one resource tokens are issued for: the MCP endpoint, which `/api/v1` accepts too. */
export const resourceOf = (origin: string) => `${origin}/mcp`;

export class OAuthError extends Error {
	constructor(
		readonly code: string,
		message: string,
		readonly status = 400
	) {
		super(message);
	}
}

export interface AuthorizeRequest {
	clientId: string;
	redirectUri: string;
	state: string | null;
	codeChallenge: string;
	resource: string;
}

export type AuthorizeOk = {
	kind: 'ok';
	request: AuthorizeRequest;
	/** `id` is the key the approved client is stored under. */
	client: OAuthClient;
	/** The host of a Client ID Metadata Document; null for a dynamically registered client, whose name is only a claim. */
	verifiedHost: string | null;
};

export type AuthorizeCheck =
	{ kind: 'error'; message: string } | { kind: 'redirect'; url: string } | AuthorizeOk;

export interface TokenResponse {
	access_token: string;
	token_type: 'Bearer';
	expires_in: number;
	refresh_token: string;
	scope: string;
}

type Param = (name: string) => unknown;

const registrationSchema = z.object({
	client_name: z.string().trim().min(1).max(100).optional(),
	redirect_uris: z.array(z.string()).min(1).max(10),
	token_endpoint_auth_method: z.literal('none').optional()
});

const text = (get: Param, name: string): string | undefined => {
	const value = get(name);
	return typeof value === 'string' && value !== '' ? value : undefined;
};

export class OAuthService {
	readonly #tokenCalls: LoginThrottle;
	readonly #documents: ClientMetadataCache;

	constructor(
		private readonly db: Db,
		private readonly repo: OAuthRepository,
		private readonly viewerOf: (userId: string) => Promise<Viewer | null>,
		private readonly box: SecretBox,
		metadataFetch: typeof fetch,
		private readonly clock: () => number = Date.now
	) {
		this.#tokenCalls = new LoginThrottle(clock, 120);
		this.#documents = new ClientMetadataCache(metadataFetch, clock);
	}

	#iso = (offsetMs = 0) => new Date(this.clock() + offsetMs).toISOString();

	/**
	 * RFC 7591 dynamic client registration for public clients. Nothing is stored: the client_id
	 * seals the metadata, and only a user's approval creates the client row.
	 */
	async register(body: unknown): Promise<Record<string, unknown>> {
		const parsed = registrationSchema.safeParse(body);
		if (!parsed.success) {
			const redirects = parsed.error.issues.some((issue) => issue.path[0] === 'redirect_uris');
			throw new OAuthError(
				redirects ? 'invalid_redirect_uri' : 'invalid_client_metadata',
				parsed.error.issues[0].message
			);
		}
		for (const uri of parsed.data.redirect_uris) {
			const problem = redirectUriProblem(uri);
			if (problem) throw new OAuthError('invalid_redirect_uri', `${uri} ${problem}`);
		}
		if (!this.box.available)
			throw new OAuthError('temporarily_unavailable', 'BRIEFLINE_SECRET_KEY is not set', 503);
		const client = {
			name: parsed.data.client_name ?? 'Unnamed application',
			redirectUris: parsed.data.redirect_uris
		};
		return {
			client_id: sealClient(this.box, client, this.clock()),
			client_id_issued_at: Math.floor(this.clock() / 1000),
			client_name: client.name,
			redirect_uris: client.redirectUris,
			token_endpoint_auth_method: 'none',
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code']
		};
	}

	/** Validates an authorization request. A bad client or redirect URI never redirects: it would send the user to an attacker. */
	async checkAuthorize(get: Param, origin: string): Promise<AuthorizeCheck> {
		const clientId = text(get, 'client_id');
		const resolved = clientId ? await this.#resolveClient(clientId) : undefined;
		if (!resolved) return { kind: 'error', message: 'This application is not registered.' };
		const { client, approved, verifiedHost } = resolved;
		const redirectUri = text(get, 'redirect_uri');
		if (!redirectUri || !redirectUriMatches(client.redirectUris, redirectUri))
			return { kind: 'error', message: 'The redirect address does not match the application.' };

		const state = text(get, 'state') ?? null;
		const fail = (error: string, description: string): AuthorizeCheck => {
			// Redirecting an application nobody approved yet would let it bounce users with no consent screen.
			if (!approved) return { kind: 'error', message: description };
			const url = new URL(redirectUri);
			url.searchParams.set('error', error);
			url.searchParams.set('error_description', description);
			if (state) url.searchParams.set('state', state);
			return { kind: 'redirect', url: url.toString() };
		};
		if (text(get, 'response_type') !== 'code')
			return fail('unsupported_response_type', 'response_type must be code');
		const codeChallenge = text(get, 'code_challenge');
		if (
			!codeChallenge ||
			!isChallenge(codeChallenge) ||
			text(get, 'code_challenge_method') !== 'S256'
		)
			return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required');
		const resource = text(get, 'resource') ?? resourceOf(origin);
		if (resource !== resourceOf(origin))
			return fail('invalid_target', `resource must be ${resourceOf(origin)}`);
		return {
			kind: 'ok',
			client,
			verifiedHost,
			request: { clientId: clientId!, redirectUri, state, codeChallenge, resource }
		};
	}

	/** The client of a client_id: an approved one, a metadata document, or a sealed registration still within its 24 hours. */
	async #resolveClient(clientId: string) {
		const stored = await this.repo.findClient(storedClientId(clientId));
		if (isMetadataDocumentId(clientId)) {
			const document = await this.#documents.get(clientId).catch(() => undefined);
			if (!document) return undefined;
			const client = { ...document, id: clientId, createdAt: stored?.createdAt ?? this.#iso() };
			return { client, approved: Boolean(stored), verifiedHost: new URL(clientId).host };
		}
		if (stored) return { client: stored, approved: true, verifiedHost: null };
		const sealed = unsealClient(this.box, clientId, this.clock());
		if (!sealed) return undefined;
		const client = { ...sealed, id: storedClientId(clientId), createdAt: this.#iso() };
		return { client, approved: false, verifiedHost: null };
	}

	/** Records the user's approval, which is what stores the client, and returns where to send the browser. */
	async approve({ request, client }: AuthorizeOk): Promise<string> {
		const code = newToken();
		await transaction(this.db, async () => {
			await this.repo.upsertClient(client);
			await this.repo.insertCode(hashToken(code), {
				clientId: client.id,
				userId: currentViewer().userId,
				redirectUri: request.redirectUri,
				codeChallenge: request.codeChallenge,
				resource: request.resource,
				expiresAt: this.#iso(CODE_TTL_MS)
			});
		});
		const url = new URL(request.redirectUri);
		url.searchParams.set('code', code);
		if (request.state) url.searchParams.set('state', request.state);
		return url.toString();
	}

	deny(request: AuthorizeRequest): string {
		const url = new URL(request.redirectUri);
		url.searchParams.set('error', 'access_denied');
		if (request.state) url.searchParams.set('state', request.state);
		return url.toString();
	}

	async token(get: Param, origin: string, ip: string): Promise<TokenResponse> {
		this.#throttle(this.#tokenCalls, ip);
		const presented = text(get, 'client_id');
		const clientId = presented && storedClientId(presented);
		if (!clientId || !(await this.repo.findClient(clientId)))
			throw new OAuthError('invalid_client', 'Unknown client_id', 401);
		const grantType = text(get, 'grant_type');
		if (grantType === 'authorization_code') return await this.#exchangeCode(get, origin, clientId);
		if (grantType === 'refresh_token') return await this.#refresh(get, origin, clientId);
		throw new OAuthError(
			grantType ? 'unsupported_grant_type' : 'invalid_request',
			'grant_type must be authorization_code or refresh_token'
		);
	}

	async #exchangeCode(get: Param, origin: string, clientId: string): Promise<TokenResponse> {
		const code = text(get, 'code');
		const verifier = text(get, 'code_verifier');
		const redirectUri = text(get, 'redirect_uri');
		if (!code || !verifier || !redirectUri)
			throw new OAuthError('invalid_request', 'code, redirect_uri and code_verifier are required');
		const codeHash = hashToken(code);
		// Consumed before any check, so a code that fails one is gone too.
		const record = await this.repo.consumeCode(codeHash, this.#iso());
		if (!record) {
			// RFC 6749 section 4.1.2: a replayed code revokes the tokens issued from it.
			const grantId = await this.repo.grantOfUsedCode(codeHash);
			if (grantId) await this.repo.deleteGrant(grantId);
		}
		if (
			!record ||
			record.expiresAt <= this.#iso() ||
			record.clientId !== clientId ||
			record.redirectUri !== redirectUri ||
			!verifyS256(verifier, record.codeChallenge)
		)
			throw new OAuthError('invalid_grant', 'The authorization code is invalid or has expired');
		this.#checkResource(get, record.resource, origin);
		return await transaction(this.db, async () => {
			const grantId = newId();
			await this.repo.setCodeGrant(codeHash, grantId);
			return await this.#issue(grantId, record.userId, clientId, record.resource);
		});
	}

	async #refresh(get: Param, origin: string, clientId: string): Promise<TokenResponse> {
		const refresh = text(get, 'refresh_token');
		if (!refresh) throw new OAuthError('invalid_request', 'refresh_token is required');
		const hash = hashToken(refresh);
		const outcome = await transaction(this.db, async () => {
			const old = await this.repo.lockRefresh(hash);
			if (!old || old.clientId !== clientId || old.expiresAt <= this.#iso())
				return { failed: 'invalid' as const };
			// A rotated token coming back means two parties hold the grant: end it for both.
			if (old.usedAt) {
				await this.repo.deleteGrant(old.grantId);
				return { failed: 'reused' as const };
			}
			this.#checkResource(get, old.resource, origin);
			await this.repo.markUsed(hash, this.#iso());
			return { response: await this.#issue(old.grantId, old.userId, clientId, old.resource) };
		});
		if ('failed' in outcome) throw new OAuthError('invalid_grant', 'The refresh token is invalid');
		return outcome.response;
	}

	#checkResource(get: Param, issuedFor: string, origin: string) {
		const requested = text(get, 'resource');
		if (issuedFor !== resourceOf(origin) || (requested && requested !== issuedFor))
			throw new OAuthError('invalid_target', `resource must be ${resourceOf(origin)}`);
	}

	async #issue(grantId: string, userId: string, clientId: string, resource: string) {
		const access = newToken();
		const refresh = newToken();
		const at = this.#iso();
		const base = { grantId, userId, clientId, resource, usedAt: null };
		const insert = (token: string, kind: TokenRecord['kind'], ttl: number) =>
			this.repo.insertToken(hashToken(token), { ...base, kind, expiresAt: this.#iso(ttl) }, at);
		await insert(access, 'access', ACCESS_TTL_MS);
		await insert(refresh, 'refresh', REFRESH_TTL_MS);
		return {
			access_token: access,
			token_type: 'Bearer' as const,
			expires_in: ACCESS_TTL_MS / 1000,
			refresh_token: refresh,
			scope: SCOPE
		};
	}

	/** RFC 7009: ends the grant the token belongs to, and says nothing about whether it existed. */
	async revoke(token: string | undefined): Promise<void> {
		if (!token) return;
		const grantId = await this.repo.grantOfToken(hashToken(token));
		if (grantId) await this.repo.deleteGrant(grantId);
	}

	/** The viewer for an access token issued for this server's MCP resource, from live team membership. */
	async resolveBearer(headers: Headers, origin: string): Promise<Viewer | null> {
		const provided = headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
		if (!provided) return null;
		const token = await this.repo.findToken(hashToken(provided), 'access');
		if (!token || token.expiresAt <= this.#iso() || token.resource !== resourceOf(origin))
			return null;
		return await this.viewerOf(token.userId);
	}

	async grants(): Promise<Grant[]> {
		return await this.repo.grantsOf(currentViewer().userId);
	}

	async revokeGrant(grantId: string): Promise<void> {
		await this.repo.deleteGrantOf(currentViewer().userId, grantId);
	}

	async sweep(): Promise<void> {
		this.#tokenCalls.purge();
		this.#documents.purge();
		await this.repo.sweep(this.#iso());
	}

	#throttle(throttle: LoginThrottle, ip: string) {
		if (throttle.blocked(ip))
			throw new OAuthError('temporarily_unavailable', 'Too many requests', 429);
		throttle.record(ip);
	}
}
