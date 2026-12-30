import { isHttpError, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { redirectUri, requireOidc, takeTransaction, viaProvider } from '#lib/server/http/oidc.ts';
import { clearLoginEmail } from '#lib/server/http/login-email.ts';
import { setSessionCookie } from '#lib/server/http/principal.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app } from '#lib/server/runtime.ts';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const oidc = requireOidc(app());
	const transaction = takeTransaction(app(), cookies, url);
	if (!transaction) redirect(303, '/login?notice=oidc-failed');
	let login;
	try {
		// The public origin, not the proxy-facing one: the token request must repeat the registered redirect URI.
		const claims = await viaProvider(() =>
			oidc.exchange(new URL(redirectUri(url) + url.search), transaction)
		);
		login = await app().users.loginWithOidc(claims);
	} catch (cause) {
		if (isHttpError(cause)) throw cause;
		console.error('[oidc] sign-in failed', cause);
		redirect(303, '/login?notice=oidc-failed');
	}
	setSessionCookie(
		cookies,
		url,
		login.token,
		transaction.rememberMe === true ? login.expiresAt : undefined
	);
	clearLoginEmail(cookies, url);
	redirect(303, safeNext(transaction.next));
};
