import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { formFailure } from '#lib/server/http/form-action.ts';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async () => ({
	teams: (await app().teams.list()).filter((team) => !team.isPersonal)
});

export const actions: Actions = {
	create: async ({ request }) => {
		let id: string;
		try {
			id = (await app().teams.create(String((await request.formData()).get('name') ?? ''))).id;
		} catch (error) {
			return formFailure(error);
		}
		redirect(303, `/teams/${id}`);
	}
};
