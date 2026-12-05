import { z } from 'zod';
import {
	createProjectSchema,
	moveProjectSchema,
	updateProjectSchema
} from '#lib/shared/domain/schemas.ts';
import { project, pick } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const projectsOperations: Operation[] = [
	defineOperation({
		name: 'list_projects',
		method: 'GET',
		path: '/projects',
		tag: 'Projects',
		summary: 'List projects with their overall progress',
		input: z.object({}),
		run: (app) => app.projects.list()
	}),
	defineOperation({
		name: 'create_project',
		mcp: { hidden: true },
		method: 'POST',
		path: '/projects',
		tag: 'Projects',
		summary: 'Create a project',
		description: 'The key prefixes every epic (KEY-E1) and task (KEY-12) of the project.',
		input: createProjectSchema,
		successStatus: 201,
		run: (app, input, { actor }) => app.projects.create(input, actor)
	}),
	defineOperation({
		name: 'get_project',
		method: 'GET',
		path: '/projects/{project}',
		tag: 'Projects',
		summary: 'Get a project with its epics and specs',
		description:
			'ready: true limits epics to the ones you can start: no open questions, approved specs (or none), not done, not fully blocked, in the order the user set. Start with the first one.',
		input: z.object({
			project,
			ready: z
				.union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
				.optional()
				.describe('Only list the epics ready to work on'),
			archived: z.boolean().optional().describe('List archived epics instead of active ones')
		}),
		run: async (app, { project, ready, archived }) => ({
			...(await app.projects.get(project)),
			epics: ready
				? await app.epics.workToDo(project)
				: await app.epics.list(project, { archived: archived ?? false }),
			specs: await app.specs.listForProject(project)
		})
	}),
	defineOperation({
		name: 'update_project',
		method: 'PATCH',
		path: '/projects/{project}',
		tag: 'Projects',
		summary: 'Rename a project or change its description',
		input: updateProjectSchema.extend({ project }),
		run: (app, input, { actor }) =>
			app.projects.update(input.project, pick(input, 'project'), actor)
	}),
	defineOperation({
		name: 'move_project',
		mcp: { hidden: true },
		method: 'POST',
		path: '/projects/{project}/move',
		tag: 'Projects',
		summary: 'Reorder projects: place a project before another one, or last',
		description:
			'Send beforeProject (id or key) to place the project just before it; omit it or send null for last. Returns the moved project.',
		input: moveProjectSchema.extend({ project }),
		run: (app, { project, ...input }) => app.projects.move(project, input)
	}),
	defineOperation({
		name: 'delete_project',
		mcp: { hidden: true },
		method: 'DELETE',
		path: '/projects/{project}',
		tag: 'Projects',
		summary: 'Delete a project and everything in it',
		input: z.object({ project }),
		run: async (app, { project }) => {
			await app.projects.delete(project);
			return { deleted: true };
		}
	})
];
