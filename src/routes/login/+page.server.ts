import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { setSessionCookie } from '#lib/server/http/principal.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

const NOTICES = new Set(['check-email', 'verified', 'reset', 'invalid-link', 'oidc-failed']);

export const load: PageServerLoad = ({ url, locals }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	const notice = url.searchParams.get('notice');
	return { next, notice: notice && NOTICES.has(notice) ? notice : null, oidc: app().oidcName };
};

export const actions: Actions = {
	login: async (event) => {
		const form = await event.request.formData();
		const email = String(form.get('email') ?? '');
		try {
			const login = await app().users.login(
				{ email, password: String(form.get('password') ?? '') },
				{ ip: clientIp(event) }
			);
			setSessionCookie(event.cookies, event.url, login.token, login.expiresAt);
		} catch (error) {
			return formFailure(error, { email });
		}
		redirect(303, safeNext(form.get('next')));
	},

	resend: async (event) => {
		const form = await event.request.formData();
		try {
			await app().users.resendVerification(String(form.get('email') ?? ''), {
				ip: clientIp(event),
				baseUrl: baseUrl(event.url),
				next: safeNext(form.get('next'))
			});
		} catch (error) {
			return formFailure(error);
		}
		return { resent: true };
	}
};
