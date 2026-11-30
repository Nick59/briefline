import { redirect } from '@sveltejs/kit';
import type { Actions } from './$types';
import { app } from '#lib/server/runtime.ts';

// The link only shows a button: mail scanners open links, and opening must not use up the token.
export const actions: Actions = {
	default: async ({ params }) => {
		const verified = await app().users.verifyEmail(params.token);
		redirect(303, `/login?notice=${verified ? 'verified' : 'invalid-link'}`);
	}
};
