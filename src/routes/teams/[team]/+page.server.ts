import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { formFailure } from '#lib/server/http/form-action.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async ({ params }) => {
	const detail = await orHttpError(() => app().teams.get(params.team));
	return {
		...detail,
		ticketing: await app().teamTicketing.get(params.team),
		providers: app().ticketing.providers(),
		connections: await app().connections.list()
	};
};

// Membership is managed here and nowhere else: these are not API operations, so an OAuth token cannot reach them.
export const actions: Actions = {
	...operationActions,
	rename: async ({ params, request }) => {
		try {
			await app().teams.rename(params.team, String((await request.formData()).get('name') ?? ''));
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	},

	invite: async ({ params, request, url }) => {
		try {
			await app().teams.inviteByEmail(
				params.team,
				String((await request.formData()).get('email') ?? ''),
				baseUrl(url)
			);
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	},

	resend: async ({ params, request, url }) => {
		try {
			await app().teams.resendInvite(
				params.team,
				String((await request.formData()).get('invite') ?? ''),
				baseUrl(url)
			);
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	},

	revoke: async ({ params, request }) => {
		try {
			await app().teams.revokeInvite(
				params.team,
				String((await request.formData()).get('invite') ?? '')
			);
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	},

	remove: async ({ params, request }) => {
		try {
			await app().teams.removeMember(
				params.team,
				String((await request.formData()).get('user') ?? '')
			);
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	},

	transfer: async ({ params, request }) => {
		try {
			await app().teams.transfer(params.team, String((await request.formData()).get('user') ?? ''));
		} catch (error) {
			return formFailure(error);
		}
		return { ok: true };
	},

	leave: async ({ params }) => {
		try {
			await app().teams.leave(params.team);
		} catch (error) {
			return formFailure(error);
		}
		redirect(303, '/teams');
	},

	delete: async ({ params }) => {
		try {
			await app().teams.delete(params.team);
		} catch (error) {
			return formFailure(error);
		}
		redirect(303, '/teams');
	}
};
