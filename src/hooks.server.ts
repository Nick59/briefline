import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { runAs } from '#lib/server/core/viewer.ts';
import { errorResponse } from '#lib/server/http/responses.ts';
import { bearerViewer, sessionViewer, unauthorized } from '#lib/server/http/principal.ts';
import { baseUrl, startApp } from '#lib/server/runtime.ts';

const isMachineEndpoint = (path: string) => path.startsWith('/api/') || path === '/mcp';

// OAuth clients are programs without a browser session; they authenticate with codes and tokens.
const OAUTH_CLIENT_PATHS = ['/oauth/register', '/oauth/token', '/oauth/revoke'];
const PUBLIC_PATHS = [
	'/login',
	'/login/oidc',
	'/login/oidc/callback',
	'/signup',
	'/logout',
	'/forgot-password',
	...OAUTH_CLIENT_PATHS
];
const PUBLIC_PREFIXES = ['/invite/', '/verify-email/', '/reset-password/', '/.well-known/'];
const FORM_TYPE = /^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)/i;
const isPublic = (path: string) =>
	PUBLIC_PATHS.includes(path) || PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));

export const init: ServerInit = async () => {
	await startApp();
};

export const handle: Handle = async (input) => {
	const response = await respond(input);
	if (response.headers.get('content-type')?.includes('text/html')) {
		response.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
		response.headers.set('X-Frame-Options', 'DENY');
	}
	return response;
};

const respond: Handle = async ({ event, resolve }) => {
	// The dev server re-evaluates modules without running init again.
	const app = await startApp();
	const path = event.url.pathname;
	event.locals.viewer = null;

	// Replaces SvelteKit's own check (kit.csrf.trustedOrigins is '*'), which also rejects the origin-less form posts of OAuth clients.
	const contentType = event.request.headers.get('content-type');
	if (
		!['GET', 'HEAD', 'OPTIONS'].includes(event.request.method) &&
		!isMachineEndpoint(path) &&
		!OAUTH_CLIENT_PATHS.includes(path) &&
		(!contentType || FORM_TYPE.test(contentType)) &&
		event.request.headers.get('origin') !== event.url.origin
	) {
		return errorResponse(403, 'forbidden_origin', 'Cross-site form submissions are forbidden');
	}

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
	const self = baseUrl(event.url);
	const viewer = await bearerViewer(app, event.request.headers, self);
	if (!viewer) {
		return unauthorized(
			self,
			/^Bearer\s+\S/i.test(event.request.headers.get('authorization') ?? '')
		);
	}
	event.locals.viewer = viewer;
	return await runAs(viewer, () => resolve(event));
};
