import { hashToken, newToken } from '../../auth/sessions.ts';
import { currentViewer } from '../../core/viewer.ts';
import { transaction } from '../../db/connection.ts';
import { isMetadataDocumentId, storedClientId, unsealClient } from './client-id.ts';
import { isChallenge } from './pkce.ts';
import { redirectUriMatches } from './redirect-uri.ts';
import {
	CODE_TTL_MS,
	resourceOf,
	text,
	type AuthorizeCheck,
	type AuthorizeOk,
	type AuthorizeRequest,
	type OAuthContext,
	type Param
} from './oauth-shared.ts';

/** Validates an authorization request. A bad client or redirect URI never redirects: it would send the user to an attacker. */
export async function checkAuthorize(
	ctx: OAuthContext,
	get: Param,
	origin: string
): Promise<AuthorizeCheck> {
	const clientId = text(get, 'client_id');
	const resolved = clientId ? await resolveClient(ctx, clientId) : undefined;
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
async function resolveClient(ctx: OAuthContext, clientId: string) {
	const stored = await ctx.repo.findClient(storedClientId(clientId));
	if (isMetadataDocumentId(clientId)) {
		const document = await ctx.documents.get(clientId).catch(() => undefined);
		if (!document) return undefined;
		const client = { ...document, id: clientId, createdAt: stored?.createdAt ?? ctx.iso() };
		return { client, approved: Boolean(stored), verifiedHost: new URL(clientId).host };
	}
	if (stored) return { client: stored, approved: true, verifiedHost: null };
	const sealed = unsealClient(ctx.box, clientId, ctx.clock());
	if (!sealed) return undefined;
	const client = { ...sealed, id: storedClientId(clientId), createdAt: ctx.iso() };
	return { client, approved: false, verifiedHost: null };
}

/** Records the user's approval, which is what stores the client, and returns where to send the browser. */
export async function approve(
	ctx: OAuthContext,
	{ request, client }: AuthorizeOk
): Promise<string> {
	const code = newToken();
	await transaction(ctx.db, async () => {
		await ctx.repo.upsertClient(client);
		await ctx.repo.insertCode(hashToken(code), {
			clientId: client.id,
			userId: currentViewer().userId,
			redirectUri: request.redirectUri,
			codeChallenge: request.codeChallenge,
			resource: request.resource,
			expiresAt: ctx.iso(CODE_TTL_MS)
		});
	});
	const url = new URL(request.redirectUri);
	url.searchParams.set('code', code);
	if (request.state) url.searchParams.set('state', request.state);
	return url.toString();
}

export function deny(request: AuthorizeRequest): string {
	const url = new URL(request.redirectUri);
	url.searchParams.set('error', 'access_denied');
	if (request.state) url.searchParams.set('state', request.state);
	return url.toString();
}
