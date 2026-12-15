import { runOperation } from '#lib/shared/lib/run-operation.ts';
import type { Board, BoardItem } from '#lib/shared/domain/types.ts';

export const PERSONAL = 'personal';

/** Items per board, the selected board, and the calls that change them. */
export class BoardModel {
	selected = $state(PERSONAL);
	boards = $state.raw<Record<string, BoardItem[]>>({});
	items = $derived(this.boards[this.selected] ?? []);

	constructor(personal: BoardItem[]) {
		this.boards = { [PERSONAL]: personal };
	}

	async select(board: string) {
		this.selected = board;
		if (!(board in this.boards)) await this.reload(board);
	}

	async reload(board = this.selected) {
		const result = await runOperation<Board>('get_board', { board }, { refresh: false });
		if (result.ok) this.boards = { ...this.boards, [board]: result.result.items };
	}

	pin(task: string) {
		return this.#change('pin_task', { task, board: this.selected });
	}

	addNote(text: string) {
		return this.#change('add_board_note', { text, board: this.selected });
	}

	move(item: string, x: number, y: number) {
		return this.#change('update_board_item', { item, x, y });
	}

	edit(item: string, text: string) {
		return this.#change('update_board_item', { item, text });
	}

	remove(item: string) {
		return this.#change('remove_board_item', { item });
	}

	async #change(op: string, input: Record<string, unknown>) {
		const board = this.selected;
		const result = await runOperation(op, input, { refresh: false });
		await this.reload(board);
		return result.ok;
	}
}
