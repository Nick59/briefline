import { hashToken } from '../../auth/sessions.ts';
import { LoginThrottle } from '../../auth/throttle.ts';
import { currentViewer, type Viewer } from '../../core/viewer.ts';
import type { SecretBox } from '../../crypto/secrets.ts';
import type { Db } from '../../db/connection.ts';
import { ClientMetadataCache } from './client-metadata.ts';
import { approve, checkAuthorize, deny } from './oauth-authorize.ts';
import { register } from './oauth-register.ts';
import {
	resourceOf,
	type AuthorizeCheck,
	type AuthorizeOk,
	type AuthorizeRequest,
	type OAuthContext,
	type Param,
	type TokenResponse
} from './oauth-shared.ts';
import { token } from './oauth-token.ts';
import type { Grant, OAuthRepository } from './repository.ts';

export {
	ACCESS_TTL_MS,
	CODE_TTL_MS,
	OAuthError,
	REFRESH_TTL_MS,
	SCOPE,
	resourceOf,
	type AuthorizeCheck,
	type AuthorizeOk,
	type AuthorizeRequest,
	type TokenResponse
} from './oauth-shared.ts';

export class OAuthService {
	readonly #ctx: OAuthContext;

	constructor(
		db: Db,
		private readonly repo: OAuthRepository,
		private readonly viewerOf: (userId: string) => Promise<Viewer | null>,
		box: SecretBox,
		metadataFetch: typeof fetch,
		clock: () => number = Date.now
	) {
		this.#ctx = {
			db,
			repo,
			box,
			clock,
			tokenCalls: new LoginThrottle(clock, 120),
			documents: new ClientMetadataCache(metadataFetch, clock),
			iso: (offsetMs = 0) => new Date(clock() + offsetMs).toISOString()
		};
	}

	async register(body: unknown): Promise<Record<string, unknown>> {
		return register(this.#ctx, body);
	}

	async checkAuthorize(get: Param, origin: string): Promise<AuthorizeCheck> {
		return await checkAuthorize(this.#ctx, get, origin);
	}

	async approve(ok: AuthorizeOk): Promise<string> {
		return await approve(this.#ctx, ok);
	}

	deny(request: AuthorizeRequest): string {
		return deny(request);
	}

	async token(get: Param, origin: string, ip: string): Promise<TokenResponse> {
		return await token(this.#ctx, get, origin, ip);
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
		if (!token || token.expiresAt <= this.#ctx.iso() || token.resource !== resourceOf(origin))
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
		this.#ctx.tokenCalls.purge();
		this.#ctx.documents.purge();
		await this.repo.sweep(this.#ctx.iso());
	}
}
