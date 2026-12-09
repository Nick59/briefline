import type { LayoutServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { registerRedirect } from '#lib/server/http/register-gate.ts';
import { app } from '#lib/server/runtime.ts';

export const load: LayoutServerLoad = async ({ params, cookies, locals, url }) => {
	if (!locals.viewer)
		return {
			user: null,
			teams: [],
			projects: [],
			activeProjectKey: null,
			activeEpics: [],
			profile: null,
			presence: null,
			inboxCount: 0
		};
	const profile = await app().profile.get();
	const teams = await app().users.teams();
	const toRegister = registerRedirect(
		url,
		profile !== null,
		teams.some((team) => team.role === 'owner' && !team.isPersonal)
	);
	if (toRegister) redirect(303, toRegister);
	const projects = await app().projects.list();
	const projectParam = 'project' in params ? params.project : undefined;
	const key = projectParam ?? cookies.get('last_project');
	const active = key
		? projects.find((p) => p.key === key.toUpperCase() || p.id === key)
		: undefined;
	if (active && projectParam)
		cookies.set('last_project', active.key, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365
		});
	return {
		user: { id: locals.viewer.userId, name: locals.viewer.name },
		teams,
		projects,
		activeProjectKey: active?.key ?? null,
		activeEpics: active ? await app().epics.list(active.id) : [],
		profile,
		presence: app().presence.snapshot(),
		inboxCount: await app().inbox.count(locals.viewer.name)
	};
};
