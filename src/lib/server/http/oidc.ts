import { error, type Cookies } from '@sveltejs/kit';
import type { Container } from '../container.ts';
import { OidcUnavailableError, type OidcTransaction } from '../modules/users/oidc.ts';
import { baseUrl } from '../runtime.ts';

export const OIDC_COOKIE = 'oidc_tx';
export const OIDC_COOKIE_PATH = '/login/oidc';
const TX_TTL_SECONDS = 10 * 60;
type LoginTransaction = OidcTransaction & { next: string; rememberMe?: boolean };

export const redirectUri = (url: URL) => `${baseUrl(url)}/login/oidc/callback`;

const cookieOptions = (url: URL) => ({
	path: OIDC_COOKIE_PATH,
	httpOnly: true,
	sameSite: 'lax' as const,
	secure: url.protocol === 'https:'
});

/** The provider client, or a 404 when single sign-on is not configured. */
export function requireOidc(app: Container) {
	if (!app.oidc) error(404, 'Single sign-on is not configured');
	return app.oidc;
}

/** Runs a provider call, turning an unreachable provider into a 502. */
export async function viaProvider<T>(call: () => Promise<T>): Promise<T> {
	try {
		return await call();
	} catch (cause) {
		if (cause instanceof OidcUnavailableError) error(502, cause.message);
		throw cause;
	}
}

export function setTransaction(
	app: Container,
	cookies: Cookies,
	url: URL,
	transaction: LoginTransaction
) {
	cookies.set(OIDC_COOKIE, app.secrets.encrypt(JSON.stringify(transaction)), {
		...cookieOptions(url),
		maxAge: TX_TTL_SECONDS
	});
}

/** Reads and deletes the cookie, so a callback can be replayed at most once. */
export function takeTransaction(
	app: Container,
	cookies: Cookies,
	url: URL
): LoginTransaction | null {
	const sealed = cookies.get(OIDC_COOKIE);
	cookies.delete(OIDC_COOKIE, cookieOptions(url));
	if (!sealed) return null;
	try {
		return JSON.parse(app.secrets.decrypt(sealed));
	} catch {
		return null;
	}
}
