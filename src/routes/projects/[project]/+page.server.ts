import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { firstPage } from '#lib/server/http/pagination.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = async ({ params, url }) => {
	const services = app();
	const project = await orHttpError(() => services.projects.get(params.project));
	if (params.project !== project.key) redirect(308, `/projects/${project.key}`);
	const specs = await services.specs.listForProject(project.id);
	const requested = url.searchParams.get('spec');
	const specId = specs.find((s) => s.id === requested)?.id ?? specs[0]?.id;
	return {
		project,
		specs,
		selectedSpec: specId ? await services.specs.get(specId) : null,
		epics: await Promise.all(
			(await services.epics.list(project.id)).map(async (epic) => ({
				...epic,
				tasks: (await services.epics.detail(epic.id)).tasks
			}))
		),
		archivedEpics: await services.epics.list(project.id, { archived: true }),
		activity: await firstPage((paging) => services.activity.forProject(project.id, paging)),
		pullStatus: (await services.ticketPull.canPull(project.id))
			? await services.ticketPull.status(project.id)
			: null,
		syncJobs: await services.ticketing.jobs({ projectId: project.id, limit: 8 })
	};
};

export const actions = operationActions;
