import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = async () => {
	const personal = (await app().users.teams()).find((team) => team.isPersonal)!;
	return {
		personalTeamId: personal.id,
		ticketing: await app().teamTicketing.get(personal.id),
		connections: await app().connections.list(),
		providers: app().ticketing.providers(),
		secretsAvailable: app().connections.secretsAvailable
	};
};

export const actions = operationActions;
