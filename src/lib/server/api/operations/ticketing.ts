import { z } from 'zod';
import {
	createTicketingConnectionSchema,
	setProjectTicketingSchema,
	updateTicketingConnectionSchema
} from '#lib/shared/domain/schemas.ts';
import { SYNC_JOB_STATUSES } from '#lib/shared/domain/constants.ts';
import { project, epic, limit, connection, pick } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const ticketingOperations: Operation[] = [
	defineOperation({
		name: 'list_ticket_providers',
		mcp: { hidden: true },
		method: 'GET',
		path: '/ticketing/providers',
		tag: 'Ticketing',
		summary: 'List the external ticketing systems this server can update',
		input: z.object({}),
		run: (app) => app.ticketing.providers()
	}),
	defineOperation({
		name: 'list_ticketing_connections',
		mcp: { hidden: true },
		method: 'GET',
		path: '/ticketing/connections',
		tag: 'Ticketing',
		summary: 'List ticketing connections and the projects using each',
		description:
			'API keys are never returned: hasSecret tells whether one is stored, secretSource whether it comes from storage, the server environment or is missing.',
		input: z.object({}),
		run: (app) => app.connections.list()
	}),
	defineOperation({
		name: 'get_ticketing_connection',
		mcp: { hidden: true },
		method: 'GET',
		path: '/ticketing/connections/{connection}',
		tag: 'Ticketing',
		summary: 'Get a ticketing connection',
		input: z.object({ connection }),
		run: (app, { connection }) => app.connections.get(connection)
	}),
	defineOperation({
		name: 'create_ticketing_connection',
		mcp: { hidden: true },
		method: 'POST',
		path: '/ticketing/connections',
		tag: 'Ticketing',
		summary: 'Create a ticketing connection',
		description:
			'Holds the account-level settings and the API key of one external system. Projects select a connection. The secret and any custom headers (for example Cloudflare Access service token headers) are encrypted with BRIEFLINE_SECRET_KEY and write-only.',
		input: createTicketingConnectionSchema,
		successStatus: 201,
		run: (app, input) => app.connections.create(input)
	}),
	defineOperation({
		name: 'update_ticketing_connection',
		mcp: { hidden: true },
		method: 'PATCH',
		path: '/ticketing/connections/{connection}',
		tag: 'Ticketing',
		summary: 'Update a ticketing connection',
		description:
			'Omit secret to keep the stored one. Send clearSecret: true to remove it. headers replaces the whole custom header list; an existing header sent without a value keeps its stored value.',
		input: updateTicketingConnectionSchema.extend({ connection }),
		run: (app, input) => app.connections.update(input.connection, pick(input, 'connection'))
	}),
	defineOperation({
		name: 'delete_ticketing_connection',
		mcp: { hidden: true },
		method: 'DELETE',
		path: '/ticketing/connections/{connection}',
		tag: 'Ticketing',
		summary: 'Delete a ticketing connection',
		description: 'Refused while a project uses the connection.',
		input: z.object({ connection }),
		run: async (app, { connection }) => {
			await app.connections.delete(connection);
			return { deleted: true };
		}
	}),
	defineOperation({
		name: 'test_ticketing_connection',
		mcp: { hidden: true },
		method: 'POST',
		path: '/ticketing/connections/{connection}/test',
		tag: 'Ticketing',
		summary: 'Check that the connection can authenticate',
		description: 'Returns { ok, message }. A failing check is a result, not an error.',
		input: z.object({ connection }),
		readOnly: true,
		run: (app, { connection }) => app.connections.test(connection)
	}),
	defineOperation({
		name: 'list_ticketing_states',
		mcp: { hidden: true },
		method: 'POST',
		path: '/projects/{project}/ticketing/states',
		tag: 'Ticketing',
		summary: 'List the states of the external project that statuses can be mapped to',
		description:
			"Uses the project's connection and target. Pass connectionId and target to preview a choice that is not saved yet. A POST only because of the body; it changes nothing.",
		input: z.object({
			project,
			connectionId: connection.optional(),
			target: setProjectTicketingSchema.shape.target
		}),
		readOnly: true,
		run: (app, { project, connectionId, target }) =>
			app.connections.listStates(project, { connectionId, target })
	}),
	defineOperation({
		name: 'list_ticketing_projects',
		mcp: { hidden: true },
		method: 'GET',
		path: '/ticketing/connections/{connection}/projects',
		tag: 'Ticketing',
		summary: 'List the projects of the external system behind a connection',
		description:
			'Returns { id, name, identifier } for providers that support it (Plane); the id is the value for the project target field. Other providers return an empty list.',
		input: z.object({ connection }),
		readOnly: true,
		run: (app, { connection }) => app.connections.listProjects(connection)
	}),
	defineOperation({
		name: 'set_project_ticketing',
		mcp: { excluded: true },
		method: 'PUT',
		path: '/projects/{project}/ticketing',
		tag: 'Ticketing',
		summary: 'Choose the project ticketing connection, target and status mapping',
		description:
			'connectionId null disconnects the project. target holds the project-level provider fields. statusMapping maps not_started, dev, test, deploy and done to { id, name } states from list_ticketing_states; unmapped keys use the provider default.',
		input: setProjectTicketingSchema.extend({ project }),
		run: (app, input, { actor }) =>
			app.connections.setProjectTicketing(input.project, pick(input, 'project'), actor)
	}),
	defineOperation({
		name: 'pull_project_tickets',
		mcp: { hidden: true },
		method: 'POST',
		path: '/projects/{project}/pull',
		tag: 'Ticketing',
		summary: 'Pull the linked tickets of a project now',
		description:
			'Starts a pull of status, title, description and new comments from the linked tickets at once, even when autoPull is off, and returns without waiting. The result is { running, lastPulledAt, updated, error }; when a pull already runs, that one continues and its status is returned. Fails with 409 when the project has no connection whose provider supports pulling.',
		input: z.object({ project }),
		run: (app, { project }) => app.ticketPull.pullNow(project)
	}),
	defineOperation({
		name: 'sync_epic_ticket',
		mcp: { excluded: true },
		method: 'POST',
		path: '/epics/{epic}/sync',
		tag: 'Ticketing',
		summary: 'Push the epic status to its linked external ticket now',
		input: z.object({ epic }),
		run: (app, { epic }, { actor }) => app.ticketing.syncEpic(epic, actor)
	}),
	defineOperation({
		name: 'list_sync_jobs',
		mcp: { hidden: true },
		method: 'GET',
		path: '/projects/{project}/sync-jobs',
		tag: 'Ticketing',
		summary: 'List ticket sync attempts with their result',
		input: z.object({
			project,
			epic: z.string().optional(),
			status: z.enum(SYNC_JOB_STATUSES).optional(),
			limit
		}),
		run: async (app, { project, epic, status, limit }) =>
			app.ticketing.jobs({
				projectId: (await app.projects.get(project)).id,
				epicId: epic ? (await app.epics.get(epic)).id : undefined,
				status,
				limit
			})
	}),
	defineOperation({
		name: 'retry_sync_job',
		mcp: { hidden: true },
		method: 'POST',
		path: '/sync-jobs/{job}/retry',
		tag: 'Ticketing',
		summary: 'Retry a failed ticket sync',
		input: z.object({ job: z.string().min(1) }),
		run: (app, { job }) => app.ticketing.retry(job)
	})
];
