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
		name: 'pin_task',
		method: 'POST',
		path: '/board/tasks',
		tag: 'Boards',
		summary: 'Pin a task to a whiteboard',
		description:
			'Pins a task to a board (team projects only for a team board). Goes under the last pinned task unless `x`, `y` are given.',
		input: boardPositionSchema.extend({ task, board }),
		successStatus: 201,
		run: (app, { task, board, ...at }) => app.boards.pinTask(task, board, at)
	}),
	defineOperation({
		name: 'add_board_note',
		method: 'POST',
		path: '/board/notes',
		tag: 'Boards',
		summary: 'Add a text note to a whiteboard',
		description:
			'Adds a markdown note (max 2000 characters). Goes under the last note unless `x`, `y` are given.',
		input: boardNoteSchema.extend({ board }),
		successStatus: 201,
		run: (app, { board, ...note }) => app.boards.addNote(note, board)
	}),
	defineOperation({
		name: 'add_board_stamp',
		method: 'POST',
		path: '/board/stamps',
		tag: 'Boards',
		summary: 'Add a stamp to a whiteboard',
		description: 'Adds a colored label stamp, optional `size` s, m, l or xl.',
		input: boardStampSchema.extend({ board }),
		successStatus: 201,
		run: (app, { board, ...stamp }) => app.boards.addStamp(stamp, board)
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
