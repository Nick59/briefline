import type { Node } from '@xyflow/svelte';
import { DEFAULT_STAMPS, type StampColor } from '#lib/shared/domain/constants.ts';
import type { BoardItem } from '#lib/shared/domain/types.ts';

export interface ItemEdit {
	text?: string;
	color?: StampColor;
}

export interface StampSpec {
	label: string;
	color: StampColor;
}

export interface NodeActions {
	editable: boolean;
	onedit?: (id: string, patch: ItemEdit) => void;
	onremove?: (id: string) => void;
}

export type BoardNodeData = { item: BoardItem } & NodeActions & Record<string, unknown>;

export const toNodes = (items: BoardItem[], actions: NodeActions): Node<BoardNodeData>[] =>
	items.map((item) => ({
		id: item.id,
		type: item.kind,
		position: { x: item.x, y: item.y },
		data: { item, ...actions }
	}));

export const NEW_NOTE = 'New note';

/** Distinct stamps of a board, latest first; the defaults while it has none. */
export function recentStamps(items: BoardItem[]): StampSpec[] {
	const seen = new Map<string, StampSpec>(DEFAULT_STAMPS.map((s) => [`${s.color}:${s.label}`, s]));
	for (const { kind, text, color } of items) {
		const key = `${color}:${text}`;
		if (kind === 'stamp' && text && color && !seen.has(key)) seen.set(key, { label: text, color });
	}
	return [...seen.values()];
}
