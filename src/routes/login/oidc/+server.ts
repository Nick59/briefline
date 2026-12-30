import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { redirectUri, requireOidc, setTransaction, viaProvider } from '#lib/server/http/oidc.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app } from '#lib/server/runtime.ts';

export const GET: RequestHandler = async ({ url, cookies }) => {
	const oidc = requireOidc(app());
	const { url: authorizationUrl, transaction } = await viaProvider(() =>
		oidc.authorizationUrl(redirectUri(url))
	);
	setTransaction(app(), cookies, url, {
		...transaction,
		next: safeNext(url.searchParams.get('next')),
		rememberMe: url.searchParams.get('rememberMe') === 'on'
	});
	redirect(303, authorizationUrl, { external: true });
};
