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

export const setLoginEmail = (cookies: Cookies, url: URL, box: SecretBox, email: string) =>
	cookies.set(LOGIN_EMAIL_COOKIE, box.encrypt(JSON.stringify({ email, at: Date.now() })), {
		...cookieOptions(url),
		maxAge: TTL_SECONDS
	});

/** The address step 1 bound, or undefined when the cookie is missing, forged or older than its TTL. */
export function getLoginEmail(cookies: Cookies, box: SecretBox): string | undefined {
	const sealed = cookies.get(LOGIN_EMAIL_COOKIE);
	if (!sealed) return undefined;
	try {
		const { email, at } = JSON.parse(box.decrypt(sealed));
		const age = Date.now() - at;
		return typeof email === 'string' && age >= 0 && age < TTL_SECONDS * 1000 ? email : undefined;
	} catch {
		return undefined;
	}
}

export const clearLoginEmail = (cookies: Cookies, url: URL) =>
	cookies.delete(LOGIN_EMAIL_COOKIE, cookieOptions(url));
