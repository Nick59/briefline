import { z } from 'zod';
import {
	boardStampSchema,
	savedStampSchema,
	boardViewSchema,
	boardItemPatchSchema,
	boardNoteSchema,
	boardPositionSchema
} from '#lib/shared/domain/schemas.ts';
import { boardRef } from '#lib/shared/domain/schemas/boards.ts';
import type { Container } from '../../container.ts';
import { InvalidInputError } from '../../core/errors.ts';
import { task } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

const item = z.string().min(1).describe('Board item id');
const board = boardRef.optional();
const version = z.coerce
	.number()
	.int()
	.min(1)
	.optional()
	.describe('Older version; default current');

const addItemInput = z.object({
	kind: z.enum(['task', 'note', 'stamp']),
	board,
	task: task.optional(),
	text: boardNoteSchema.shape.text.optional(),
	label: boardStampSchema.shape.label.optional(),
	color: boardStampSchema.shape.color.optional(),
	size: boardStampSchema.shape.size,
	x: boardPositionSchema.shape.x,
	y: boardPositionSchema.shape.y
});
type AddItem = z.output<typeof addItemInput>;

const KIND_FIELDS = {
	task: { required: ['task'], optional: [] },
	note: { required: ['text'], optional: [] },
	stamp: { required: ['label', 'color'], optional: ['size'] }
} as const;

function assertKindFields(input: AddItem) {
	const { required, optional } = KIND_FIELDS[input.kind];
	const allowed: readonly string[] = [...required, ...optional];
	for (const field of ['task', 'text', 'label', 'color', 'size'] as const) {
		const given = input[field] !== undefined;
		if (!given && allowed.includes(field) && !optional.includes(field as never))
			throw new InvalidInputError(`A ${input.kind} needs ${field}`);
		if (given && !allowed.includes(field))
			throw new InvalidInputError(`${field} does not apply to a ${input.kind}`);
	}
}

function addBoardItem(app: Container, input: AddItem) {
	assertKindFields(input);
	const { board, x, y } = input;
	if (input.kind === 'task') return app.boards.pinTask(input.task!, board, { x, y });
	if (input.kind === 'note') return app.boards.addNote({ text: input.text!, x, y }, board);
	const { label, color, size } = input;
	return app.boards.addStamp({ label: label!, color: color!, size, x, y }, board);
}

export const boardsOperations: Operation[] = [
	defineOperation({
		name: 'get_board',
		method: 'GET',
		path: '/board',
		tag: 'Boards',
		summary: 'Read a whiteboard',
		description:
			"Returns `{ board, version, current, versions, items }` for your whiteboard or a team's: pinned tasks, notes and stamps (`text` label, `color`, `size`) at `x`, `y`, sized `width`, `height`.",
		input: z.object({ board, version }),
		run: (app, { board, version }) => app.boards.get(board, version)
	}),
	defineOperation({
		name: 'add_board_item',
		method: 'POST',
		path: '/board/items',
		tag: 'Boards',
		summary: 'Add an item to a whiteboard',
		description:
			'`kind` task needs `task`; note needs `text` (markdown); stamp needs `label` and `color`, optional `size`. Goes under the last item of its kind unless `x`, `y` are given.',
		input: addItemInput,
		successStatus: 201,
		run: (app, input) => addBoardItem(app, input)
	}),
	defineOperation({
		name: 'save_board_stamp',
		method: 'POST',
		path: '/board/saved-stamps',
		tag: 'Boards',
		summary: 'Save a stamp in your palette',
		description:
			'Keeps a label and color in your stamp palette, on every board. Saving twice is a no-op.',
		input: savedStampSchema,
		mcp: { excluded: true },
		run: async (app, stamp) => {
			await app.boards.saveStamp(stamp);
			return { saved: true };
		}
	}),
	defineOperation({
		name: 'forget_board_stamp',
		method: 'POST',
		path: '/board/saved-stamps/forget',
		tag: 'Boards',
		summary: 'Remove a stamp from your palette',
		description:
			'Removes a saved label and color from your stamp palette. A missing one is a no-op.',
		input: savedStampSchema,
		mcp: { excluded: true },
		run: async (app, stamp) => {
			await app.boards.forgetStamp(stamp);
			return { forgotten: true };
		}
	}),
	defineOperation({
		name: 'save_board_view',
		method: 'POST',
		path: '/board/view',
		tag: 'Boards',
		summary: 'Remember where you left a whiteboard',
		description: 'Stores your pan (`x`, `y`) and `zoom` of a board; it reopens there.',
		input: boardViewSchema.extend({ board }),
		mcp: { excluded: true },
		run: async (app, { board, ...view }) => {
			await app.boards.saveView(view, board);
			return { saved: true };
		}
	}),
	defineOperation({
		name: 'clean_board',
		method: 'POST',
		path: '/board/clean',
		tag: 'Boards',
		summary: 'Start an empty whiteboard version',
		description: 'Starts an empty version; the old one stays read-only.',
		input: z.object({ board }),
		mcp: { excluded: true },
		run: (app, { board }) => app.boards.clean(board)
	}),
	defineOperation({
		name: 'update_board_item',
		method: 'PATCH',
		path: '/board/items/{item}',
		tag: 'Boards',
		summary: 'Edit a board item',
		description:
			'Moves, resizes (`width`, `height`; not stamps) or edits (`text`, `color`, `size` for stamps) an item. Current version only.',
		input: boardItemPatchSchema.extend({ item }),
		run: (app, { item, ...patch }) => app.boards.update(item, patch)
	}),
	defineOperation({
		name: 'remove_board_item',
		method: 'DELETE',
		path: '/board/items/{item}',
		tag: 'Boards',
		summary: 'Remove an item from a whiteboard',
		description: 'Unpins a task or deletes a note or stamp.',
		input: z.object({ item }),
		run: async (app, { item }) => {
			await app.boards.remove(item);
			return { removed: true };
		}
	})
];
