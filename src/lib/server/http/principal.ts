import type { Cookies, RequestEvent } from '@sveltejs/kit';
import type { Container } from '../container.ts';
import type { Viewer } from '../core/viewer.ts';
import { errorResponse } from './responses.ts';

export const SESSION_COOKIE = 'briefline_session';

export function setSessionCookie(cookies: Cookies, url: URL, token: string, expiresAt?: Date) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: url.protocol === 'https:',
		...(expiresAt ? { expires: expiresAt } : {})
	});
}

export const clearSessionCookie = (cookies: Cookies, url: URL) =>
	cookies.delete(SESSION_COOKIE, { path: '/', secure: url.protocol === 'https:' });

/** The person behind the login cookie. */
export const sessionViewer = (app: Container, cookies: Cookies): Promise<Viewer | null> =>
	app.users.viewerFor(cookies.get(SESSION_COOKIE));

/** The user behind an OAuth access token. */
export const bearerViewer = (app: Container, headers: Headers, origin: string) =>
	app.oauth.resolveBearer(headers, origin);

export const isSafeMethod = (method: string) => ['GET', 'HEAD', 'OPTIONS'].includes(method);

export async function apiPrincipal(
	app: Container,
	{ request, cookies, url }: Pick<RequestEvent, 'request' | 'cookies' | 'url'>,
	bearerOrigin: string,
	allowSession: boolean
) {
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) {
		return errorResponse(403, 'forbidden_origin', `Requests from ${origin} are not allowed`);
	}

	if (allowSession && !request.headers.has('authorization')) {
		const viewer = await sessionViewer(app, cookies);
		if (!viewer) return unauthorized(bearerOrigin, false);
		if (!isSafeMethod(request.method) && origin !== url.origin) {
			return errorResponse(
				403,
				'forbidden_origin',
				'Session requests require a same-origin Origin'
			);
		}
		return { viewer, auth: 'session' as const };
	}

	const viewer = await bearerViewer(app, request.headers, bearerOrigin);
	if (viewer) return { viewer, auth: 'bearer' as const };
	return unauthorized(
		bearerOrigin,
		/^Bearer\s+\S/i.test(request.headers.get('authorization') ?? '')
	);
}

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
