import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { clearLoginEmail, setLoginEmail } from '#lib/server/http/login-email.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

const NOTICES = new Set(['reset', 'invalid-link', 'oidc-failed']);

const passwordPath = (next: string) => `/login/password?next=${encodeURIComponent(next)}`;

export const load: PageServerLoad = ({ url, locals, cookies }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	const notice = url.searchParams.get('notice');
	const validNotice = notice && NOTICES.has(notice) ? notice : null;
	const { oidcName } = app();
	clearLoginEmail(cookies, url);
	return { next, notice: validNotice, oidc: oidcName };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const email = String(form.get('email') ?? '');
		const resume = form.get('intent') === 'resume';
		const next = safeNext(form.get('next'));
		let known: boolean;
		try {
			({ known } = await app().users.identify(email, {
				ip: clientIp(event),
				baseUrl: baseUrl(event.url),
				next,
				resume
			}));
		} catch (error) {
			return formFailure(error, { email });
		}
		const address = email.trim();
		if (!known) {
			if (resume) return { stale: true };
			return { sent: true, email: address };
		}
		const { secrets } = app();
		setLoginEmail(event.cookies, event.url, secrets, address);
		redirect(303, passwordPath(next));
	}
};
