import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';

export const load: PageServerLoad = async () => {
	return {
		connections: await app().connections.list(),
		providers: app().ticketing.providers(),
		secretsAvailable: app().connections.secretsAvailable
	};
};
