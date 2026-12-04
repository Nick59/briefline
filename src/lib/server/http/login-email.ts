import type { Cookies } from '@sveltejs/kit';

export const LOGIN_EMAIL_COOKIE = 'login_email';
const TTL_SECONDS = 10 * 60;

const cookieOptions = (url: URL) => ({
	path: '/login',
	httpOnly: true,
	sameSite: 'lax' as const,
	secure: url.protocol === 'https:'
});

export const setLoginEmail = (cookies: Cookies, url: URL, email: string) =>
	cookies.set(LOGIN_EMAIL_COOKIE, email, { ...cookieOptions(url), maxAge: TTL_SECONDS });

export const getLoginEmail = (cookies: Cookies): string | undefined =>
	cookies.get(LOGIN_EMAIL_COOKIE);

export const clearLoginEmail = (cookies: Cookies, url: URL) =>
	cookies.delete(LOGIN_EMAIL_COOKIE, cookieOptions(url));
