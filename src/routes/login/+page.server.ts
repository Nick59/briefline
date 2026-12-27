import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { clearLoginEmail, setLoginEmail } from '#lib/server/http/login-email.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

const NOTICES = new Set(['reset', 'invalid-link', 'oidc-failed']);

export const load: PageServerLoad = ({ url, locals, cookies }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	clearLoginEmail(cookies, url);
	const notice = url.searchParams.get('notice');
	return { next, notice: notice && NOTICES.has(notice) ? notice : null, oidc: app().oidcName };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const email = String(form.get('email') ?? '');
		const rememberMe = form.get('rememberMe') === 'on';
		const next = safeNext(form.get('next'));
		let known: boolean;
		try {
			({ known } = await app().users.identify(email, {
				ip: clientIp(event),
				baseUrl: baseUrl(event.url),
				next
			}));
		} catch (error) {
			return formFailure(error, { email, rememberMe });
		}
		if (!known) return { sent: true, email: email.trim() };
		setLoginEmail(event.cookies, event.url, app().secrets, email.trim(), rememberMe);
		redirect(303, `/login/password?next=${encodeURIComponent(next)}`);
	}
};
