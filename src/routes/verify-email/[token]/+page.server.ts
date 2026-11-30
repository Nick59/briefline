import { redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/server/http/safe-next.ts';
import type { Actions } from './$types';
import { app } from '#lib/server/runtime.ts';

// The link only shows a button: mail scanners open links, and opening must not use up the token.
export const actions: Actions = {
	default: async ({ params, url }) => {
		const verified = await app().users.verifyEmail(params.token);
		const next = safeNext(url.searchParams.get('next'));
		const carry = next === '/' ? '' : `&next=${encodeURIComponent(next)}`;
		redirect(303, `/login?notice=${verified ? 'verified' : 'invalid-link'}${carry}`);
	}
};
