import { redirect } from '@sveltejs/kit';
import type { Actions } from './$types';
import { formFailure } from '#lib/server/http/form-action.ts';
import { app } from '#lib/server/runtime.ts';

export const actions: Actions = {
	default: async ({ request, params }) => {
		const form = await request.formData();
		try {
			await app().users.resetPassword(params.token, String(form.get('password') ?? ''));
		} catch (error) {
			return formFailure(error);
		}
		redirect(303, '/login?notice=reset');
	}
};
