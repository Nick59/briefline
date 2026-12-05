import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { clearSessionCookie, SESSION_COOKIE } from '#lib/server/http/principal.ts';
import { app } from '#lib/server/runtime.ts';

export const POST: RequestHandler = async ({ cookies, url }) => {
	await app().users.logout(cookies.get(SESSION_COOKIE));
	clearSessionCookie(cookies, url);
	redirect(303, '/login');
};
