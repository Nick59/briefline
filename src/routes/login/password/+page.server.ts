import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { clearLoginEmail, getLoginEmail } from '#lib/server/http/login-email.ts';
import { setSessionCookie } from '#lib/server/http/principal.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = ({ url, locals, cookies }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	const email = getLoginEmail(cookies, app().secrets);
	if (!email) redirect(303, `/login?next=${encodeURIComponent(next)}`);
	return { email, next, oidc: app().oidcName };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const next = safeNext(form.get('next'));
		const email = getLoginEmail(event.cookies, app().secrets);
		if (!email) redirect(303, `/login?next=${encodeURIComponent(next)}`);
		try {
			const login = await app().users.login(
				{ email, password: String(form.get('password') ?? '') },
				{ ip: clientIp(event) }
			);
			setSessionCookie(event.cookies, event.url, login.token, login.expiresAt);
		} catch (error) {
			return formFailure(error);
		}
		clearLoginEmail(event.cookies, event.url);
		redirect(303, next);
	}
};
