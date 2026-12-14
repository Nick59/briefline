import { resourceOf, SCOPE } from './service.ts';

/** RFC 9728 */
export const protectedResourceMetadata = (origin: string) => ({
	resource: resourceOf(origin),
	authorization_servers: [origin],
	bearer_methods_supported: ['header'],
	scopes_supported: [SCOPE]
});

/** RFC 8414 */
export const authorizationServerMetadata = (origin: string) => ({
	issuer: origin,
	authorization_endpoint: `${origin}/oauth/authorize`,
	token_endpoint: `${origin}/oauth/token`,
	registration_endpoint: `${origin}/oauth/register`,
	revocation_endpoint: `${origin}/oauth/revoke`,
	response_types_supported: ['code'],
	grant_types_supported: ['authorization_code', 'refresh_token'],
	code_challenge_methods_supported: ['S256'],
	token_endpoint_auth_methods_supported: ['none'],
	scopes_supported: [SCOPE],
	client_id_metadata_document_supported: true
});
