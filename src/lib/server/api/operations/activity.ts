import { z } from 'zod';
import { defineOperation, type Operation } from '../operation.ts';

export const activityOperations: Operation[] = [
	defineOperation({
		name: 'list_agents',
		method: 'GET',
		path: '/agents',
		tag: 'Activity',
		summary: 'Agents that have used the API or MCP, with when they were last seen',
		description:
			'Any request with an X-Actor header counts as seen. `status` is online (seen in the last 5 minutes), away (5 to 20 minutes) or offline. Agents that called register_agent also carry `repo`, `name` and `role`.',
		input: z.object({}),
		run: async (app) => {
			const registrations = await app.sessions.registrations();
			return app.presence
				.withStatus()
				.map((agent) => ({ ...agent, ...registrations.get(agent.actor) }));
		}
	})
];
