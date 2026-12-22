import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';

export const load: PageServerLoad = async ({ params }) => {
	const spec = await orHttpError(() => app().specs.get(params.spec));
	if (spec.kind !== 'artifact') error(404, 'Not an artifact');
	return { spec };
};
