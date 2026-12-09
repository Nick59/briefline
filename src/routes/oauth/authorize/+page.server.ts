import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { isLoopback } from '#lib/server/modules/oauth/redirect-uri.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

// Without a session the hook has already sent the browser to /login?next=<this URL>.
export const load: PageServerLoad = async ({ url, locals }) => {
	const check = await app().oauth.checkAuthorize(
		(name) => url.searchParams.get(name),
		baseUrl(url)
	);
	if (check.kind === 'redirect') redirect(302, check.url, { external: true });
	if (check.kind === 'error') return { problem: check.message };
	const { request, client } = check;
	const target = new URL(request.redirectUri);
	return {
		problem: null,
		clientName: client.name,
		verifiedHost: check.verifiedHost,
		redirectHost: target.host,
		localhostOnly: isLoopback(request.redirectUri),
		userName: locals.viewer!.name,
		request
	};
};

const decide =
	(answer: 'approve' | 'deny'): Actions[string] =>
	async ({ request, url }) => {
		const form = await request.formData();
		// The hidden fields are only a transport: the request is validated again like a fresh one.
		const check = await app().oauth.checkAuthorize((name) => form.get(name), baseUrl(url));
		if (check.kind === 'redirect') redirect(302, check.url, { external: true });
		if (check.kind === 'error') return { problem: check.message };
		const target =
			answer === 'approve' ? await app().oauth.approve(check) : app().oauth.deny(check.request);
		redirect(302, target, { external: true });
	};

export const actions: Actions = { approve: decide('approve'), deny: decide('deny') };
