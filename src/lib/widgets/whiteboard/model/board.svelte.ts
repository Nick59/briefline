import { runOperation } from '#lib/shared/lib/run-operation.ts';
import type { Board } from '#lib/shared/domain/types.ts';
import { readStored, writeStored } from '#lib/shared/lib/local-storage.ts';
import type { Viewport } from '@xyflow/svelte';
import {
	parseViewport,
	parseStamps,
	recentStamps,
	stampKey,
	type ItemEdit,
	type StampSpec
} from './nodes.ts';

export const PERSONAL = 'personal';

// shortcut: saved stamps live in this browser only, move them to the server if teammates must share them
const savedKey = (board: string) => `briefline.board-stamps.${board}`;
const viewportKey = (board: string) => `briefline.board-viewport.${board}`;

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
	#saved = $state.raw<Record<string, StampSpec[]>>({});
	savedStamps = $derived(this.#saved[this.selected] ?? []);
	readOnly = $derived(this.viewing !== null);
	stamps = $derived(recentStamps(this.shown, this.savedStamps));
	/** Saved stamps that are neither a default nor on the board. */
	removable = $derived.by(() => {
		const kept = recentStamps(this.shown).map(stampKey);
		return this.savedStamps.filter((s) => !kept.includes(stampKey(s)));
	});

	constructor(personal: Board) {
		this.boards = { [PERSONAL]: personal };
		this.#loadSaved(PERSONAL);
	}

	saveStamp(stamp: StampSpec) {
		if (this.savedStamps.some((s) => stampKey(s) === stampKey(stamp))) return;
		this.#storeSaved([...this.savedStamps, stamp]);
	}

	forgetStamp(stamp: StampSpec) {
		this.#storeSaved(this.savedStamps.filter((s) => stampKey(s) !== stampKey(stamp)));
	}

	/** Where the selected board was last left in this browser. */
	storedViewport() {
		return parseViewport(readStored(viewportKey(this.selected)));
	}

	storeViewport(viewport: Viewport) {
		writeStored(viewportKey(this.selected), JSON.stringify(viewport));
	}

	#loadSaved(board: string) {
		if (board in this.#saved) return;
		this.#saved = { ...this.#saved, [board]: parseStamps(readStored(savedKey(board))) };
	}

	#storeSaved(next: StampSpec[]) {
		this.#saved = { ...this.#saved, [this.selected]: next };
		writeStored(savedKey(this.selected), JSON.stringify(next));
	}

	async select(board: string) {
		this.selected = board;
		this.#loadSaved(board);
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

	pin(task: string, at?: { x: number; y: number }) {
		return this.#change('pin_task', { task, ...at });
	}

	addNote(text: string, at?: { x: number; y: number }) {
		return this.#change('add_board_note', { text, ...at });
	}

	addStamp({ label, color }: StampSpec, at?: { x: number; y: number }) {
		return this.#change('add_board_stamp', { label, color, ...at });
	}

	move(item: string, x: number, y: number) {
		return this.#change('update_board_item', { item, x, y }, false);
	}

	resize(item: string, width: number, height: number) {
		return this.#change('update_board_item', { item, width, height }, false);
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
