import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { formFailure } from '#lib/server/http/form-action.ts';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async () => {
	const [teams, projects, connections] = await Promise.all([
		app().teams.list(),
		app().projects.list(),
		app().connections.list()
	]);
	return {
		teams: await Promise.all(
			teams.map(async (team) => {
				const { connectionId } = await app().teamTicketing.get(team.id);
				return {
					...team,
					projectCount: projects.filter((project) => project.teamId === team.id).length,
					sync: connections.find((connection) => connection.id === connectionId)?.name ?? null
				};
			})
		)
	};
};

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
