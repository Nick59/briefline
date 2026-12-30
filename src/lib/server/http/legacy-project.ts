import { redirect, type RequestHandler } from '@sveltejs/kit';
import { app } from '../runtime.ts';
import { orHttpError } from './load.ts';

// A bare key may become ambiguous as the viewer joins more teams. Never cache this redirect.
export const redirectLegacyProject: RequestHandler = async ({ params, url }) => {
	const project = await orHttpError(() => app().projects.get(params.project!));
	const suffix = url.pathname.split('/').slice(3).join('/');
	redirect(
		307,
		`/projects/${project.teamSlug}/${project.key}${suffix ? '/' + suffix : ''}${url.search}`
	);
};
