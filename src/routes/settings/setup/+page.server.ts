import type { PageServerLoad } from './$types';
import { operations } from '#lib/server/api/operations/index.ts';
import { baseUrl } from '#lib/server/runtime.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = ({ url }) => ({
	origin: baseUrl(url),
	operations: operations.map(({ name, method, path, summary, tag }) => ({
		name,
		method,
		path: `/api/v1${path}`,
		summary,
		tag
	}))
});

export const actions = operationActions;
