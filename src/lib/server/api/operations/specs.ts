import { z } from 'zod';
import { createSpecSchema, updateSpecSchema } from '#lib/shared/domain/schemas.ts';
import {
	project,
	epic,
	task,
	spec,
	pick,
	specOwner,
	BRIEF_GUIDANCE,
	briefCheck
} from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const specsOperations: Operation[] = [
	defineOperation({
		name: 'add_spec',
		method: 'POST',
		path: '/specs',
		tag: 'Specs',
		summary: 'Attach a markdown spec to a project, epic or task',
		description: `Send exactly one of project, epic or task. Specs are for plans, designs and reference; content the user must act on (a script to run, commands, manual steps) goes in the task description, not in a spec. ${BRIEF_GUIDANCE}`,
		input: createSpecSchema.extend({
			project: project.optional(),
			epic: epic.optional(),
			task: task.optional()
		}),
		mcp: { required: ['brief'], check: briefCheck },
		successStatus: 201,
		run: async (app, input, { actor }) => {
			const owner = specOwner(input);
			const data = pick(input, 'project', 'epic', 'task');
			if (owner.type === 'project') return await app.specs.createForProject(owner.id, data, actor);
			if (owner.type === 'epic') return await app.specs.createForEpic(owner.id, data, actor);
			return await app.specs.createForTask(owner.id, data, actor);
		}
	}),
	defineOperation({
		name: 'get_spec',
		method: 'GET',
		path: '/specs/{spec}',
		tag: 'Specs',
		summary: 'Get a spec with its markdown content and human brief',
		input: z.object({ spec }),
		run: (app, { spec }) => app.specs.get(spec)
	}),
	defineOperation({
		name: 'list_spec_versions',
		mcp: { excluded: true },
		method: 'GET',
		path: '/specs/{spec}/versions',
		tag: 'Specs',
		summary: 'List the versions of a spec, newest first, the current one included',
		input: z.object({ spec }),
		run: (app, { spec }) => app.specs.versions(spec)
	}),
	defineOperation({
		name: 'update_spec',
		method: 'PATCH',
		path: '/specs/{spec}',
		tag: 'Specs',
		summary: 'Edit a spec. Changing the content clears its human brief unless you send a new one.',
		description: `Over MCP, brief is required whenever content is sent, so the human brief always matches the content. Title, kind and position edits do not need it. Send brief alone to rewrite the brief and leave the content untouched. ${BRIEF_GUIDANCE}`,
		input: updateSpecSchema.extend({ spec }),
		mcp: { check: (input) => (input.content !== undefined ? briefCheck(input) : null) },
		run: (app, input, { actor }) => app.specs.update(input.spec, pick(input, 'spec'), actor)
	}),
	defineOperation({
		name: 'delete_spec',
		method: 'DELETE',
		path: '/specs/{spec}',
		tag: 'Specs',
		summary: 'Delete a spec',
		input: z.object({ spec }),
		run: async (app, { spec }, { actor }) => {
			await app.specs.delete(spec, actor);
			return { deleted: true };
		}
	}),
	defineOperation({
		name: 'translate_spec',
		mcp: { excluded: true },
		method: 'POST',
		path: '/specs/{spec}/brief',
		tag: 'Specs',
		summary: 'Translate a spec into a plain-language brief for humans',
		description:
			'Uses Claude when ANTHROPIC_API_KEY is set, otherwise an offline rule-based translator.',
		input: z.object({
			spec,
			engine: z.string().optional().describe('heuristic, or the engine id')
		}),
		run: (app, { spec, engine }, { actor }) => app.specs.translate(spec, actor, engine)
	})
];
