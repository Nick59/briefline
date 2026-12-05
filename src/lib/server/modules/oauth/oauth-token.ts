import { hashToken, newToken } from '../../auth/sessions.ts';
import type { LoginThrottle } from '../../auth/throttle.ts';
import { newId } from '../../core/ids.ts';
import { transaction } from '../../db/connection.ts';
import { storedClientId } from './client-id.ts';
import { verifyS256 } from './pkce.ts';
import type { TokenRecord } from './repository.ts';
import {
	ACCESS_TTL_MS,
	OAuthError,
	REFRESH_TTL_MS,
	SCOPE,
	resourceOf,
	text,
	type OAuthContext,
	type Param,
	type TokenResponse
} from './oauth-shared.ts';

export async function token(
	ctx: OAuthContext,
	get: Param,
	origin: string,
	ip: string
): Promise<TokenResponse> {
	throttle(ctx.tokenCalls, ip);
	const presented = text(get, 'client_id');
	const clientId = presented && storedClientId(presented);
	if (!clientId || !(await ctx.repo.findClient(clientId)))
		throw new OAuthError('invalid_client', 'Unknown client_id', 401);
	const grantType = text(get, 'grant_type');
	if (grantType === 'authorization_code') return await exchangeCode(ctx, get, origin, clientId);
	if (grantType === 'refresh_token') return await refresh(ctx, get, origin, clientId);
	throw new OAuthError(
		grantType ? 'unsupported_grant_type' : 'invalid_request',
		'grant_type must be authorization_code or refresh_token'
	);
}

async function exchangeCode(
	ctx: OAuthContext,
	get: Param,
	origin: string,
	clientId: string
): Promise<TokenResponse> {
	const code = text(get, 'code');
	const verifier = text(get, 'code_verifier');
	const redirectUri = text(get, 'redirect_uri');
	if (!code || !verifier || !redirectUri)
		throw new OAuthError('invalid_request', 'code, redirect_uri and code_verifier are required');
	const codeHash = hashToken(code);
	// Consumed before any check, so a code that fails one is gone too.
	const record = await ctx.repo.consumeCode(codeHash, ctx.iso());
	if (!record) {
		// RFC 6749 section 4.1.2: a replayed code revokes the tokens issued from it.
		const grantId = await ctx.repo.grantOfUsedCode(codeHash);
		if (grantId) await ctx.repo.deleteGrant(grantId);
	}
	if (
		!record ||
		record.expiresAt <= ctx.iso() ||
		record.clientId !== clientId ||
		record.redirectUri !== redirectUri ||
		!verifyS256(verifier, record.codeChallenge)
	)
		throw new OAuthError('invalid_grant', 'The authorization code is invalid or has expired');
	checkResource(get, record.resource, origin);
	return await transaction(ctx.db, async () => {
		const grantId = newId();
		await ctx.repo.setCodeGrant(codeHash, grantId);
		return await issue(ctx, grantId, record.userId, clientId, record.resource);
	});
}

async function refresh(
	ctx: OAuthContext,
	get: Param,
	origin: string,
	clientId: string
): Promise<TokenResponse> {
	const refresh = text(get, 'refresh_token');
	if (!refresh) throw new OAuthError('invalid_request', 'refresh_token is required');
	const hash = hashToken(refresh);
	const outcome = await transaction(ctx.db, async () => {
		const old = await ctx.repo.lockRefresh(hash);
		if (!old || old.clientId !== clientId || old.expiresAt <= ctx.iso())
			return { failed: 'invalid' as const };
		// A rotated token coming back means two parties hold the grant: end it for both.
		if (old.usedAt) {
			await ctx.repo.deleteGrant(old.grantId);
			return { failed: 'reused' as const };
		}
		checkResource(get, old.resource, origin);
		await ctx.repo.markUsed(hash, ctx.iso());
		return { response: await issue(ctx, old.grantId, old.userId, clientId, old.resource) };
	});
	if ('failed' in outcome) throw new OAuthError('invalid_grant', 'The refresh token is invalid');
	return outcome.response;
}

function checkResource(get: Param, issuedFor: string, origin: string) {
	const requested = text(get, 'resource');
	if (issuedFor !== resourceOf(origin) || (requested && requested !== issuedFor))
		throw new OAuthError('invalid_target', `resource must be ${resourceOf(origin)}`);
}

async function issue(
	ctx: OAuthContext,
	grantId: string,
	userId: string,
	clientId: string,
	resource: string
) {
	const access = newToken();
	const refresh = newToken();
	const at = ctx.iso();
	const base = { grantId, userId, clientId, resource, usedAt: null };
	const insert = (token: string, kind: TokenRecord['kind'], ttl: number) =>
		ctx.repo.insertToken(hashToken(token), { ...base, kind, expiresAt: ctx.iso(ttl) }, at);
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

function throttle(throttle: LoginThrottle, ip: string) {
	if (throttle.blocked(ip))
		throw new OAuthError('temporarily_unavailable', 'Too many requests', 429);
	throttle.record(ip);
}
