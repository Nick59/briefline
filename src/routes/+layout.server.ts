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
			activeProjectId: null,
			activeEpics: [],
			profile: null,
			presence: null,
			inboxCount: 0,
			reminders: []
		};
	const profile = await app().profile.get();
	const teams = await app().users.teams();
	const toRegister = registerRedirect(url, profile !== null);
	if (toRegister) redirect(303, toRegister);
	const projects = await app().projects.list();
	const projectParam = 'project' in params ? params.project : undefined;
	const team = 'team' in params ? params.team : undefined;
	const lastProject = cookies.get('last_project');
	const active = projectParam
		? projects.find(
				(p) =>
					p.teamSlug === team && (p.key === projectParam.toUpperCase() || p.id === projectParam)
			)
		: projects.find((p) => p.id === lastProject);
	if (active && projectParam)
		cookies.set('last_project', active.id, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24 * 365
		});
	return {
		user: { id: locals.viewer.userId, name: locals.viewer.name },
		teams,
		projects,
		activeProjectId: active?.id ?? null,
		activeEpics: active ? await app().epics.list(active.id) : [],
		profile,
		presence: app().presence.snapshot(),
		inboxCount: await app().inbox.count(locals.viewer.name),
		reminders: await app().reminders.list()
	};
};
