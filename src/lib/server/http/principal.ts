import type { Cookies } from '@sveltejs/kit';
import type { Container } from '../container.ts';
import type { Viewer } from '../core/viewer.ts';
import { errorResponse } from './responses.ts';

export const SESSION_COOKIE = 'briefline_session';

export function setSessionCookie(cookies: Cookies, url: URL, token: string, expiresAt: Date) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		expires: expiresAt
	});
}

export const clearSessionCookie = (cookies: Cookies, url: URL) =>
	cookies.delete(SESSION_COOKIE, { path: '/', secure: url.protocol === 'https:' });

/** Dashboard pages: the person behind the login cookie. */
export const sessionViewer = (app: Container, cookies: Cookies): Promise<Viewer | null> =>
	app.users.viewerFor(cookies.get(SESSION_COOKIE));

/** Machine endpoints: the user behind an OAuth access token. A cookie never reaches here. */
export const bearerViewer = (app: Container, headers: Headers, origin: string) =>
	app.oauth.resolveBearer(headers, origin);

/** The 401 challenge of RFC 9728 section 5.1, which is how an MCP client finds the authorization server. */
export function unauthorized(origin: string, tokenSent: boolean) {
	const params = [
		`resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
		'scope="mcp"',
		...(tokenSent ? ['error="invalid_token"'] : [])
	];
	return errorResponse(
		401,
		'unauthorized',
		'Connect with OAuth: the client discovers the authorization server from the WWW-Authenticate header',
		{ 'www-authenticate': `Bearer ${params.join(', ')}` }
	);
}
