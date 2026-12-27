import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import {
	clearLoginEmail,
	clearRememberedLoginEmail,
	getRememberedLoginEmail,
	setLoginEmail,
	setRememberedLoginEmail
} from '#lib/server/http/login-email.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

const NOTICES = new Set(['reset', 'invalid-link', 'oidc-failed']);

const passwordPath = (next: string) => `/login/password?next=${encodeURIComponent(next)}`;

export const load: PageServerLoad = ({ url, locals, cookies }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	const notice = url.searchParams.get('notice');
	const validNotice = notice && NOTICES.has(notice) ? notice : null;
	const { secrets, oidcName } = app();
	if (!validNotice) {
		const email = getRememberedLoginEmail(cookies, secrets);
		if (email) {
			setRememberedLoginEmail(cookies, url, secrets, email);
			setLoginEmail(cookies, url, secrets, email);
			redirect(303, passwordPath(next));
		}
	}
	clearLoginEmail(cookies, url);
	return { next, notice: validNotice, oidc: oidcName };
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
		const address = email.trim();
		if (!known) {
			clearRememberedLoginEmail(event.cookies, event.url);
			return { sent: true, email: address };
		}
		const { secrets } = app();
		setRememberedLoginEmail(event.cookies, event.url, secrets, address);
		setLoginEmail(event.cookies, event.url, secrets, address, rememberMe);
		redirect(303, passwordPath(next));
	}
};
