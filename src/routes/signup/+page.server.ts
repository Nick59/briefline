import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clientIp, formFailure } from '#lib/server/http/form-action.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

export const load: PageServerLoad = ({ url, locals }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.viewer) redirect(303, next);
	return { next, oidc: app().oidcName };
};

export const actions: Actions = {
	default: async (event) => {
		const form = await event.request.formData();
		const name = String(form.get('name') ?? '');
		const email = String(form.get('email') ?? '');
		const next = safeNext(form.get('next'));
		try {
			await app().users.signup(
				{ name, email, password: String(form.get('password') ?? '') },
				{ ip: clientIp(event), baseUrl: baseUrl(event.url), next }
			);
		} catch (error) {
			return formFailure(error, { name, email });
		}
		redirect(303, `/login?notice=check-email&next=${encodeURIComponent(next)}`);
	}
};
