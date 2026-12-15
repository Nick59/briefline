import { z } from 'zod';
import {
	boardBadgeSchema,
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
			"Returns `{ board, version, current, versions, items }` for your whiteboard or a team's. Items are pinned tasks (key, title, stages), text notes and badges, at `x`, `y`.",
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
			'Pins a task to your board or a team board (team projects only). Placed after the last item unless `x`, `y` are given. An already pinned task returns its existing item.',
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
			'Adds a text note (markdown, up to 2000 characters) to your board or a team board. Placed after the last item unless `x`, `y` are given.',
		input: boardNoteSchema.extend({ board }),
		successStatus: 201,
		run: (app, { board, ...note }) => app.boards.addNote(note, board)
	}),
	defineOperation({
		name: 'add_board_badge',
		method: 'POST',
		path: '/board/badges',
		tag: 'Boards',
		summary: 'Add a badge to a whiteboard',
		description: 'Adds a badge (`blocked`, `info_needed`, `tests`) to your board or a team board.',
		input: boardBadgeSchema.extend({ board }),
		successStatus: 201,
		run: (app, { board, ...badge }) => app.boards.addBadge(badge, board)
	}),
	defineOperation({
		name: 'clean_board',
		method: 'POST',
		path: '/board/clean',
		tag: 'Boards',
		summary: 'Start an empty whiteboard version',
		description: 'Starts a new empty version. The old one is kept, read-only.',
		input: z.object({ board }),
		mcp: { excluded: true },
		run: (app, { board }) => app.boards.clean(board)
	}),
	defineOperation({
		name: 'update_board_item',
		method: 'PATCH',
		path: '/board/items/{item}',
		tag: 'Boards',
		summary: 'Move a board item or edit a note',
		description: "Moves an item (`x`, `y`) or edits a note's `text`. Current version only.",
		input: boardItemPatchSchema.extend({ item }),
		run: (app, { item, ...patch }) => app.boards.update(item, patch)
	}),
	defineOperation({
		name: 'remove_board_item',
		method: 'DELETE',
		path: '/board/items/{item}',
		tag: 'Boards',
		summary: 'Remove an item from a whiteboard',
		description: 'Unpins a task or deletes a note; the task is not changed.',
		input: z.object({ item }),
		run: async (app, { item }) => {
			await app.boards.remove(item);
			return { removed: true };
		}
	})
];
