import { runOperation } from '#lib/shared/lib/run-operation.ts';
import type { Board } from '#lib/shared/domain/types.ts';
import type { Viewport } from '@xyflow/svelte';
import { recentStamps, stampKey, type ItemEdit, type StampSpec } from './nodes.ts';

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
	/** The viewer's saved stamps, shared by all their boards. */
	savedStamps = $state.raw<StampSpec[]>([]);
	/** The viewer's remembered view of each board, by board key. */
	views = $state.raw<Record<string, Viewport>>({});
	readOnly = $derived(this.viewing !== null);
	stamps = $derived(recentStamps(this.shown, this.savedStamps));
	/** Saved stamps that are neither a default nor on the board. */
	removable = $derived.by(() => {
		const kept = recentStamps(this.shown).map(stampKey);
		return this.savedStamps.filter((s) => !kept.includes(stampKey(s)));
	});

	constructor(personal: Board, savedStamps: StampSpec[], views: Record<string, Viewport>) {
		this.boards = { [PERSONAL]: personal };
		this.savedStamps = savedStamps;
		this.views = views;
	}

	saveStamp(stamp: StampSpec) {
		if (this.savedStamps.some((s) => stampKey(s) === stampKey(stamp))) return;
		return this.#changeStamps('save_board_stamp', stamp, [...this.savedStamps, stamp]);
	}

	forgetStamp(stamp: StampSpec) {
		return this.#changeStamps(
			'forget_board_stamp',
			stamp,
			this.savedStamps.filter((s) => stampKey(s) !== stampKey(stamp))
		);
	}

	/** Where the selected board was last left. */
	storedViewport() {
		return this.views[this.selected];
	}

	storeViewport(viewport: Viewport) {
		const old = this.views[this.selected];
		if (old?.x === viewport.x && old.y === viewport.y && old.zoom === viewport.zoom) return;
		this.views = { ...this.views, [this.selected]: viewport };
		const { x, y, zoom } = viewport;
		void runOperation(
			'save_board_view',
			{ board: this.selected, x, y, zoom },
			{ refresh: false, silent: true }
		);
	}

	async #changeStamps(
		op: 'save_board_stamp' | 'forget_board_stamp',
		{ label, color }: StampSpec,
		next: StampSpec[]
	) {
		const before = this.savedStamps;
		this.savedStamps = next;
		const result = await runOperation(op, { label, color }, { refresh: false });
		if (!result.ok) this.savedStamps = before;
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

	pin(task: string, at?: { x: number; y: number }) {
		return this.#change('add_board_item', { kind: 'task', task, ...at });
	}

	addNote(text: string, at?: { x: number; y: number }) {
		return this.#change('add_board_item', { kind: 'note', text, ...at });
	}

	addStamp({ label, color }: StampSpec, at?: { x: number; y: number }) {
		return this.#change('add_board_item', { kind: 'stamp', label, color, ...at });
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

	async #change(
		op: 'add_board_item' | 'clean_board' | 'update_board_item' | 'remove_board_item',
		input: Record<string, unknown>,
		withBoard = true
	) {
		const board = this.selected;
		const result = await runOperation(op, withBoard ? { ...input, board } : input, {
			refresh: false
		});
		await this.reload(board);
		return result.ok;
	}
}
