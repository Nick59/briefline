import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { formFailure } from '#lib/server/http/form-action.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async ({ url }) => ({
	next: safeNext(url.searchParams.get('next'))
});

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const next = safeNext(form.get('next'));
		const name = String(form.get('name') ?? '');
		let id: string;
		try {
			id = (await app().teams.create(name)).id;
		} catch (error) {
			return formFailure(error, { name });
		}
		redirect(303, next === '/' ? `/teams/${id}` : next);
	}
};
