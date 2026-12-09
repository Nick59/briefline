import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.viewer) redirect(303, '/');
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		try {
			await app().users.forgotPassword(String(form.get('email') ?? ''), {
				ip: clientIp(event),
				baseUrl: baseUrl(event.url)
			});
		} catch (error) {
			return formFailure(error);
		}
		return { sent: true };
	}
};
