import type { PageServerLoad } from './$types';
import { ACTIVITY_WHO, type ActivityWho } from '#lib/shared/domain/actors.ts';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { loadPage } from '#lib/server/http/pagination.ts';

const ACTIVITY_PAGE_SIZE = 50;

export const load: PageServerLoad = async ({ url }) => {
	const services = app();
	const requestedProject = url.searchParams.get('project');
	const project = requestedProject
		? (await orHttpError(() => services.projects.get(requestedProject))).id
		: undefined;
	const requestedWho = url.searchParams.get('who');
	const who = ACTIVITY_WHO.find((value) => value === requestedWho) ?? ('all' as ActivityWho);
	const actor = url.searchParams.get('actor') || undefined;
	return {
		filters: { project: project ?? null, who, actor: actor ?? null },
		actors: await services.activity.actors(),
		activity: await loadPage(
			url,
			'page',
			(paging) => services.activity.list({ project, who, actor, ...paging }),
			ACTIVITY_PAGE_SIZE
		)
	};
};
