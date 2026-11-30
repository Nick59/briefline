import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = async ({ params }) => ({
	project: await orHttpError(() => app().projects.get(params.project)),
	providers: app().ticketing.providers(),
	connections: await app().connections.list()
});

export const actions = operationActions;
