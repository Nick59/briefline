import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { formFailure } from '#lib/server/http/form-action.ts';

export const load: PageServerLoad = async ({ params }) => ({
	project: await orHttpError(() => app().projects.get(`${params.team}/${params.project}`))
});

export const actions: Actions = {
	move: async ({ params, request }) => {
		let project;
		try {
			const source = await app().projects.get(`${params.team}/${params.project}`);
			await app().teams.moveProject(
				source.id,
				String((await request.formData()).get('team') ?? '')
			);
			project = await app().projects.get(source.id);
		} catch (error) {
			return formFailure(error);
		}
		redirect(303, `/projects/${project.teamSlug}/${project.key}/settings`);
	}
};
