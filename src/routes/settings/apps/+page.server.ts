import type { Actions, PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async () => ({ grants: await app().oauth.grants() });

export const actions: Actions = {
	revoke: async ({ request }) => {
		const grant = (await request.formData()).get('grant');
		if (typeof grant === 'string') await app().oauth.revokeGrant(grant);
	}
};
