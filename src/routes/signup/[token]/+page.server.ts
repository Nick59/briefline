import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { AccountExistsError, InvalidInputError } from '#lib/server/core/errors.ts';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { setSessionCookie } from '#lib/server/http/principal.ts';
import { app } from '#lib/server/runtime.ts';

// Mail scanners open links, so the page only peeks; the action consumes the token.
export const load: PageServerLoad = async ({ params, locals }) => {
	if (locals.viewer) redirect(303, '/');
	const link = await app().users.peekSignup(params.token);
	if (!link) redirect(303, '/login?notice=invalid-link');
	return { email: link.email };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const name = String(form.get('name') ?? '');
		let done;
		try {
			done = await app().users.completeSignup(
				event.params.token,
				{ name, password: String(form.get('password') ?? '') },
				{ ip: clientIp(event) }
			);
		} catch (error) {
			if (error instanceof AccountExistsError) redirect(303, '/login?notice=account-exists');
			if (error instanceof InvalidInputError) redirect(303, '/login?notice=invalid-link');
			return formFailure(error, { name });
		}
		setSessionCookie(event.cookies, event.url, done.token, done.expiresAt);
		redirect(303, done.next);
	}
};
