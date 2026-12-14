import { z } from 'zod';
import { userProfileSchema } from '#lib/shared/domain/schemas.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const profileOperations: Operation[] = [
	defineOperation({
		name: 'get_user_profile',
		mcp: { excluded: true },
		method: 'GET',
		path: '/profile',
		tag: 'Profile',
		summary: 'Who the user is and how to write for them',
		description:
			'Returns the profile (null until the user fills it in) and a short guidance string. Adapt your tone and every spec brief to the role and coding level.',
		input: z.object({}),
		run: (app) => app.profile.view()
	}),
	defineOperation({
		name: 'update_user_profile',
		mcp: { hidden: true },
		method: 'PUT',
		path: '/profile',
		tag: 'Profile',
		summary: 'Set the user profile',
		description:
			'There is one profile per Briefline install. The dashboard asks for it on first launch.',
		input: userProfileSchema,
		run: (app, input) => app.profile.update(input)
	})
];
