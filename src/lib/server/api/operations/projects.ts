import { z } from 'zod';
import {
	type CreateProjectInput,
	createProjectSchema,
	moveProjectSchema,
	updateProjectSchema
} from '#lib/shared/domain/schemas.ts';
import { InvalidInputError } from '../../core/errors.ts';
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
		name: 'get_project',
		method: 'GET',
		path: '/projects/{project}',
		tag: 'Projects',
		summary: 'Get a project with its epics and specs',
		description: "ready: true lists only the epics you can start, in the user's order.",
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
		name: 'save_project',
		method: 'PUT',
		path: '/projects',
		tag: 'Projects',
		summary: 'Create a project, or update one',
		description:
			'Omit `project` to create (`key` and `name` required; `teamId` defaults to your first team). Pass `project` to rename or redescribe; `key` and `teamId` cannot change.',
		input: updateProjectSchema.extend({
			project: project.optional(),
			teamId: createProjectSchema.shape.teamId,
			key: createProjectSchema.shape.key.optional()
		}),
		run: (app, { project, ...input }, { actor }) => {
			if (!project) return app.projects.create(input as CreateProjectInput, actor);
			if (input.key || input.teamId)
				throw new InvalidInputError('key and teamId apply only when creating a project');
			return app.projects.update(project, pick(input, 'key', 'teamId'), actor);
		}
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
