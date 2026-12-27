import type { Cookies } from '@sveltejs/kit';
import type { SecretBox } from '../crypto/secrets.ts';

export const LOGIN_EMAIL_COOKIE = 'login_email';
const TTL_SECONDS = 10 * 60;

// Sealed like the OIDC transaction cookie: a client cannot swap in another address.

const cookieOptions = (url: URL) => ({
	path: '/login',
	httpOnly: true,
	sameSite: 'lax' as const,
	secure: url.protocol === 'https:'
});

export const setLoginEmail = (
	cookies: Cookies,
	url: URL,
	box: SecretBox,
	email: string,
	rememberMe = false
) =>
	cookies.set(
		LOGIN_EMAIL_COOKIE,
		box.encrypt(JSON.stringify({ email, rememberMe, at: Date.now() })),
		{ ...cookieOptions(url), maxAge: TTL_SECONDS }
	);

export function getLoginEmail(cookies: Cookies, box: SecretBox) {
	const sealed = cookies.get(LOGIN_EMAIL_COOKIE);
	if (!sealed) return undefined;
	try {
		const { email, rememberMe, at } = JSON.parse(box.decrypt(sealed));
		const age = Date.now() - at;
		if (typeof email !== 'string' || !(age >= 0 && age < TTL_SECONDS * 1000)) return undefined;
		return { email, rememberMe: rememberMe === true };
	} catch {
		return undefined;
	}
}

export const clearLoginEmail = (cookies: Cookies, url: URL) =>
	cookies.delete(LOGIN_EMAIL_COOKIE, cookieOptions(url));
