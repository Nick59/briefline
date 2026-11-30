import type { Actions, PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { formFailure } from '#lib/server/http/form-action.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = async ({ params }) => ({
	project: await orHttpError(() => app().projects.get(params.project)),
	providers: app().ticketing.providers(),
	connections: await app().connections.list()
});

export const actions: Actions = {
	...operationActions,
	move: async ({ params, request }) => {
		try {
			await app().teams.moveProject(
				params.project,
				String((await request.formData()).get('team') ?? '')
			);
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	}
};
