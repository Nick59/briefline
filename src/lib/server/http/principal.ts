import { timingSafeEqual } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { Container } from '../container.ts';
import type { Viewer } from '../core/viewer.ts';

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

/**
 * Machine endpoints, for now: PM_API_TOKEN acts as the oldest account.
 * No token configured, a wrong token or no account yet all mean no viewer.
 */
export async function tokenViewer(
	app: Container,
	headers: Headers,
	token: string | null
): Promise<Viewer | null> {
	const provided = headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1] ?? '';
	if (!token) return null;
	const a = Buffer.from(provided);
	const b = Buffer.from(token);
	if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
	return await app.users.oldestViewer();
}
