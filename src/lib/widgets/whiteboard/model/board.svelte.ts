import { runOperation } from '#lib/shared/lib/run-operation.ts';
import type { Board } from '#lib/shared/domain/types.ts';
import { recentStamps, type ItemEdit, type StampSpec } from './nodes.ts';

export const PERSONAL = 'personal';

/** Current boards by id, the selected board, and the calls that change them. */
export class BoardModel {
	selected = $state(PERSONAL);
	boards = $state.raw<Record<string, Board>>({});
	/** An older version being read, or null while the current one is shown. */
	viewing = $state<Board | null>(null);
	board = $derived(this.boards[this.selected]);
	/** The current version, which the preview always shows. */
	items = $derived(this.board?.items ?? []);
	shown = $derived(this.viewing?.items ?? this.items);
	/** Kept here so it survives tab and version switches while the page lives. */
	toolbarCollapsed = $state(false);
	readOnly = $derived(this.viewing !== null);
	stamps = $derived(recentStamps(this.shown));

	constructor(personal: Board) {
		this.boards = { [PERSONAL]: personal };
	}

	async select(board: string) {
		this.selected = board;
		this.viewing = null;
		if (!(board in this.boards)) await this.reload(board);
	}

	async reload(board = this.selected) {
		const result = await runOperation<Board>('get_board', { board }, { refresh: false });
		if (result.ok) this.boards = { ...this.boards, [board]: result.result };
	}

	async view(version: number) {
		if (version === this.board?.current) {
			this.viewing = null;
			return;
		}
		const board = this.selected;
		const result = await runOperation<Board>('get_board', { board, version }, { refresh: false });
		if (result.ok && board === this.selected) this.viewing = result.result;
	}

	async clean() {
		const ok = await this.#change('clean_board', {});
		if (ok) this.viewing = null;
		return ok;
	}

	pin(task: string) {
		return this.#change('pin_task', { task });
	}

	addNote(text: string) {
		return this.#change('add_board_note', { text });
	}

	addStamp({ label, color }: StampSpec) {
		return this.#change('add_board_stamp', { label, color });
	}

	move(item: string, x: number, y: number) {
		return this.#change('update_board_item', { item, x, y }, false);
	}

	edit(item: string, patch: ItemEdit) {
		return this.#change('update_board_item', { item, ...patch }, false);
	}

	remove(item: string) {
		return this.#change('remove_board_item', { item }, false);
	}

	async #change(op: string, input: Record<string, unknown>, withBoard = true) {
		const board = this.selected;
		const result = await runOperation(op, withBoard ? { ...input, board } : input, {
			refresh: false
		});
		await this.reload(board);
		return result.ok;
	}
}
