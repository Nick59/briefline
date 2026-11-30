import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { runAs } from '#lib/server/core/viewer.ts';
import { errorResponse } from '#lib/server/http/responses.ts';
import { sessionViewer, tokenViewer } from '#lib/server/http/principal.ts';
import { apiToken, startApp } from '#lib/server/runtime.ts';

const isMachineEndpoint = (path: string) => path.startsWith('/api/') || path === '/mcp';

const PUBLIC_PATHS = ['/login', '/signup', '/logout', '/forgot-password'];
const PUBLIC_PREFIXES = ['/verify-email/', '/reset-password/'];
const isPublic = (path: string) =>
	PUBLIC_PATHS.includes(path) || PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));

export const init: ServerInit = async () => {
	await startApp();
};

export const handle: Handle = async ({ event, resolve }) => {
	// The dev server re-evaluates modules without running init again.
	const app = await startApp();
	const path = event.url.pathname;
	event.locals.viewer = null;

	if (!isMachineEndpoint(path)) {
		const viewer = await sessionViewer(app, event.cookies);
		event.locals.viewer = viewer;
		if (viewer) return await runAs(viewer, () => resolve(event));
		// Without a viewer every scoped query fails, so public pages can only touch their own data.
		if (isPublic(path)) return await resolve(event);
		if (await app.users.hasUsers())
			redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
		redirect(303, '/signup');
	}

	// Agents do not send Origin; browsers do. A foreign Origin means another site is calling us.
	const origin = event.request.headers.get('origin');
	if (origin && origin !== event.url.origin) {
		return errorResponse(403, 'forbidden_origin', `Requests from ${origin} are not allowed`);
	}
	const viewer = await tokenViewer(app, event.request.headers, apiToken());
	if (!viewer) {
		return errorResponse(
			401,
			'unauthorized',
			'Send the API token as "Authorization: Bearer <PM_API_TOKEN>" once an account exists',
			{ 'www-authenticate': 'Bearer' }
		);
	}
	event.locals.viewer = viewer;
	return await runAs(viewer, () => resolve(event));
};
