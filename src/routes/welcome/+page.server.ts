import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { formFailure } from '#lib/server/http/form-action.ts';
import { safeNext } from '#lib/server/http/safe-next.ts';
import type { UserProfileInput } from '#lib/shared/domain/schemas.ts';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async ({ url, parent }) => {
	const next = safeNext(url.searchParams.get('next'));
	const { profile, user } = await parent();
	if (profile) redirect(303, next);
	return { next, name: user?.name ?? '' };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const next = safeNext(form.get('next'));
		// The service validates the shape; the cast only lets unchecked form text reach it.
		const values = {
			name: String(form.get('name') ?? ''),
			role: String(form.get('role') ?? ''),
			roleOther: String(form.get('roleOther') ?? ''),
			codingLevel: String(form.get('codingLevel') ?? '')
		};
		try {
			await app().profile.update(values as UserProfileInput);
		} catch (error) {
			return formFailure(error, values);
		}
		redirect(303, next);
	}
};
