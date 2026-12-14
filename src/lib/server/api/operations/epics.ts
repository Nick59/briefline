import { z } from 'zod';
import { createEpicSchema, moveEpicSchema, updateEpicSchema } from '#lib/shared/domain/schemas.ts';
import { project, epic, pick, BRIEF_GUIDANCE, BRIEF_REQUIRED } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const epicsOperations: Operation[] = [
	defineOperation({
		name: 'create_epic',
		method: 'POST',
		path: '/projects/{project}/epics',
		tag: 'Epics',
		summary: 'Create an epic, optionally with its full plan',
		description: `Pass tasks (each with its specs) and epic specs in one call. Use this to turn an AI-generated plan into a trackable epic. Every spec with content needs a brief over MCP. ${BRIEF_GUIDANCE}`,
		input: createEpicSchema.extend({ project }),
		mcp: {
			check: (input) =>
				[...(input.specs ?? []), ...(input.tasks ?? []).flatMap((t) => t.specs ?? [])].some(
					(spec) => spec.content && !spec.brief
				)
					? BRIEF_REQUIRED
					: null
		},
		successStatus: 201,
		run: (app, input, { actor }) => app.epics.create(input.project, pick(input, 'project'), actor)
	}),
	defineOperation({
		name: 'get_epic',
		method: 'GET',
		path: '/epics/{epic}',
		tag: 'Epics',
		summary: 'Get an epic with its tasks, specs, questions and progress',
		description:
			'questions lists every question thread of the epic with its replies in messages; openQuestions counts the open ones. Tasks cannot be started while any is open or specsApprovedAt is null. specsApprovedBy identifies who approved. Approval is a one-time gate: later spec changes keep the epic approved.',
		input: z.object({ epic }),
		run: (app, { epic }) => app.epics.detail(epic)
	}),
	defineOperation({
		name: 'update_epic',
		method: 'PATCH',
		path: '/epics/{epic}',
		tag: 'Epics',
		summary: 'Update an epic, including its linked external ticket',
		description:
			'archived: true hides the epic from the project board and work lists, archived: false restores it (cancelled tasks stay cancelled). archived: true returns 409 epic_has_open_tasks while unfinished tasks remain; force: true cancels them first (reason "Epic archived").',
		input: updateEpicSchema.extend({ epic }),
		run: (app, input, { actor }) => app.epics.update(input.epic, pick(input, 'epic'), actor)
	}),
	defineOperation({
		name: 'archive_done_epics',
		method: 'POST',
		path: '/projects/{project}/epics/archive-done',
		tag: 'Epics',
		summary: 'Archive every completed epic of a project',
		input: z.object({ project }),
		run: async (app, { project }, { actor }) => ({
			archived: await app.epics.archiveDone(project, actor)
		})
	}),
	defineOperation({
		name: 'approve_epic_specs',
		method: 'POST',
		path: '/epics/{epic}/specs/approve',
		tag: 'Epics',
		summary: 'Approve the specs of an epic',
		description:
			'Record approval after a person reviews the epic and task specs. When the epic has specs, tasks cannot start until specsApprovedAt is set (409 specs_not_approved); creating tasks is not blocked. Open questions still block starts. Approval is a one-time gate: later spec changes keep the epic approved.',
		input: z.object({ epic }),
		run: (app, { epic }, { actor }) => app.epics.approveSpecs(epic, actor)
	}),
	defineOperation({
		name: 'move_epic',
		mcp: { excluded: true },
		method: 'POST',
		path: '/epics/{epic}/move',
		tag: 'Epics',
		summary: 'Reorder epics: place an epic before another one of the same project, or last',
		description:
			'Send beforeEpic (id or key) to place the epic just before it; omit it or send null for last. Returns the moved epic.',
		input: moveEpicSchema.extend({ epic }),
		run: (app, { epic, ...input }) => app.epics.move(epic, input)
	}),
	defineOperation({
		name: 'delete_epic',
		method: 'DELETE',
		path: '/epics/{epic}',
		tag: 'Epics',
		summary: 'Delete an epic with its tasks and specs',
		input: z.object({ epic }),
		run: async (app, { epic }, { actor }) => {
			await app.epics.delete(epic, actor);
			return { deleted: true };
		}
	})
];
