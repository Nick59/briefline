import { error, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { InviteInvalidError } from '#lib/server/core/errors.ts';
import { app } from '#lib/server/runtime.ts';

const gone: () => never = () => error(410, new InviteInvalidError().message);

export const load: PageServerLoad = async ({ params, locals }) => {
	const team = await app().teams.inviteTeam(params.token, locals.viewer?.userId ?? null);
	if (!team) gone();
	if (locals.viewer && locals.viewer.teamIds.includes(team.id)) redirect(303, '/');
	return {
		team: { name: team.name },
		invitedEmail: team.invitedEmail,
		signedIn: locals.viewer !== null,
		next: `/invite/${params.token}`
	};
};

export const actions: Actions = {
	join: async ({ params, locals }) => {
		if (!locals.viewer)
			redirect(303, `/login?next=${encodeURIComponent(`/invite/${params.token}`)}`);
		try {
			await app().teams.join(params.token);
		} catch (cause) {
			if (cause instanceof InviteInvalidError) gone();
			throw cause;
		}
		redirect(303, '/');
	}
};
