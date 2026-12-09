import { z } from 'zod';
import { sealClient } from './client-id.ts';
import { redirectUriProblem } from './redirect-uri.ts';
import { OAuthError, type OAuthContext } from './oauth-shared.ts';

const registrationSchema = z.object({
	client_name: z.string().trim().min(1).max(100).optional(),
	redirect_uris: z.array(z.string()).min(1).max(10),
	token_endpoint_auth_method: z.literal('none').optional()
});

/**
 * RFC 7591 dynamic client registration for public clients. Nothing is stored: the client_id
 * seals the metadata, and only a user's approval creates the client row.
 */
export async function register(ctx: OAuthContext, body: unknown): Promise<Record<string, unknown>> {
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
	if (!ctx.box.available)
		throw new OAuthError('temporarily_unavailable', 'BRIEFLINE_SECRET_KEY is not set', 503);
	const client = {
		name: parsed.data.client_name ?? 'Unnamed application',
		redirectUris: parsed.data.redirect_uris
	};
	return {
		client_id: sealClient(ctx.box, client, ctx.clock()),
		client_id_issued_at: Math.floor(ctx.clock() / 1000),
		client_name: client.name,
		redirect_uris: client.redirectUris,
		token_endpoint_auth_method: 'none',
		grant_types: ['authorization_code', 'refresh_token'],
		response_types: ['code']
	};
}
