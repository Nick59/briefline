import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { firstPage } from '#lib/server/http/pagination.ts';

export const load: PageServerLoad = async () => {
	const services = app();
	return {
		activity: await firstPage((paging) => services.activity.recent(paging)),
		board: await services.boards.get(),
		stamps: await services.boards.stamps(),
		views: await services.boards.views()
	};
};
