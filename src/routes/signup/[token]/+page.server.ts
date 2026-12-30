import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { InvalidInputError } from '#lib/server/core/errors.ts';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { setRememberedLoginEmail } from '#lib/server/http/login-email.ts';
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
		const rememberMe = form.get('rememberMe') === 'on';
		let done;
		try {
			done = await app().users.completeSignup(
				event.params.token,
				{ password: String(form.get('password') ?? '') },
				{ ip: clientIp(event) }
			);
		} catch (error) {
			if (error instanceof InvalidInputError) redirect(303, '/login?notice=invalid-link');
			return formFailure(error, { rememberMe });
		}
		setRememberedLoginEmail(event.cookies, event.url, app().secrets, done.email);
		setSessionCookie(event.cookies, event.url, done.token, rememberMe ? done.expiresAt : undefined);
		redirect(303, `/welcome?next=${encodeURIComponent(done.next)}`);
	}
};
