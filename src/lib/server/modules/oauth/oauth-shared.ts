import type { LoginThrottle } from '../../auth/throttle.ts';
import type { SecretBox } from '../../crypto/secrets.ts';
import type { Db } from '../../db/connection.ts';
import type { ClientMetadataCache } from './client-metadata.ts';
import type { OAuthClient, OAuthRepository } from './repository.ts';

export const SCOPE = 'mcp';
export const CODE_TTL_MS = 10 * 60_000;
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

export type Param = (name: string) => unknown;

export const text = (get: Param, name: string): string | undefined => {
	const value = get(name);
	return typeof value === 'string' && value !== '' ? value : undefined;
};

export interface OAuthContext {
	db: Db;
	repo: OAuthRepository;
	box: SecretBox;
	clock: () => number;
	tokenCalls: LoginThrottle;
	documents: ClientMetadataCache;
	iso(offsetMs?: number): string;
}
