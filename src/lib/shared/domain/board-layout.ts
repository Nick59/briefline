import type { BoardItem } from './types.ts';

type LayoutItem = Pick<BoardItem, 'id' | 'kind' | 'x' | 'y'> & { height?: number | null };

export type SlotKind = 'task' | 'text';

export const GAP = 16;
const CARD_WIDTH = 224;
const DEFAULT_HEIGHT: Record<SlotKind, number> = { task: 96, text: 120 };
const COLUMN_X: Record<SlotKind, number> = { task: 0, text: CARD_WIDTH + 2 * GAP };

/** The slot under the last item of the kind, or the top of the kind's column when there is none. */
export function nextSlot(
	items: readonly LayoutItem[],
	kind: SlotKind,
	heightOf?: (item: LayoutItem) => number | undefined
): { x: number; y: number } {
	const last = items.findLast((item) => item.kind === kind);
	if (!last) return { x: COLUMN_X[kind], y: 0 };
	return {
		x: Math.round(last.x),
		y: Math.round(last.y + (heightOf?.(last) ?? last.height ?? DEFAULT_HEIGHT[kind]) + GAP)
	};
}
