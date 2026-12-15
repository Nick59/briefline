import { z } from 'zod';
import {
	boardItemPatchSchema,
	boardNoteSchema,
	boardPositionSchema
} from '#lib/shared/domain/schemas.ts';
import { boardRef } from '#lib/shared/domain/schemas/boards.ts';
import { task } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

const item = z.string().min(1).describe('Board item id');
const board = boardRef.optional();

export const boardsOperations: Operation[] = [
	defineOperation({
		name: 'get_board',
		method: 'GET',
		path: '/board',
		tag: 'Boards',
		summary: 'Read a whiteboard',
		description:
			"Returns `{ board, items }` for your whiteboard or a team's. Items are pinned tasks (key, title, stages) and text notes, at `x`, `y`.",
		input: z.object({ board }),
		run: (app, { board }) => app.boards.get(board)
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
		name: 'update_board_item',
		method: 'PATCH',
		path: '/board/items/{item}',
		tag: 'Boards',
		summary: 'Move a board item or edit a note',
		description:
			"Moves an item (`x`, `y`) or edits a note's `text`. Only items on your board or your teams' boards.",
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
