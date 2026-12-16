import type { Node, Viewport } from '@xyflow/svelte';
import {
	DEFAULT_STAMPS,
	STAMP_COLORS,
	STAMP_LABEL_MAX,
	type StampColor
} from '#lib/shared/domain/constants.ts';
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
	onresize?: (id: string, width: number, height: number) => void;
}

export type BoardNodeData = { item: BoardItem } & NodeActions & Record<string, unknown>;

// Cards always get a width so they follow the resize handle live.
const CARD_WIDTH = 224;

export const toNodes = (items: BoardItem[], actions: NodeActions): Node<BoardNodeData>[] =>
	items.map((item) => ({
		id: item.id,
		type: item.kind,
		position: { x: item.x, y: item.y },
		...(item.kind !== 'stamp' && { width: item.width ?? CARD_WIDTH }),
		...(item.height != null && { height: item.height }),
		data: { item, ...actions }
	}));

export const STAMP_MIME = 'application/x-briefline-stamp';

export const stampKey = (s: StampSpec) => `${s.color}:${s.label}`;

/** Defaults first, then the stamps on the board in first-use order, then the saved ones. */
export function recentStamps(items: BoardItem[], saved: StampSpec[] = []): StampSpec[] {
	const seen = new Map<string, StampSpec>(DEFAULT_STAMPS.map((s) => [stampKey(s), s]));
	const add = (stamp: StampSpec) => seen.has(stampKey(stamp)) || seen.set(stampKey(stamp), stamp);
	for (const { kind, text, color } of items) {
		if (kind === 'stamp' && text && color) add({ label: text, color });
	}
	saved.forEach(add);
	return [...seen.values()];
}

/** Reads a stored or dropped stamp list, keeping the valid entries and dropping the rest. */
export function parseStamps(raw: string | null): StampSpec[] {
	try {
		const parsed: unknown = JSON.parse(raw ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(isStamp);
	} catch {
		return [];
	}
}

export function parseViewport(raw: string | null): Viewport | undefined {
	try {
		const { x, y, zoom } = (JSON.parse(raw ?? 'null') ?? {}) as Partial<Viewport>;
		const finite = [x, y, zoom].every((n) => typeof n === 'number' && Number.isFinite(n));
		return finite && zoom! > 0 ? { x: x!, y: y!, zoom: zoom! } : undefined;
	} catch {
		return undefined;
	}
}

export function isStamp(value: unknown): value is StampSpec {
	const s = value as Partial<StampSpec> | null;
	return (
		typeof s?.label === 'string' &&
		s.label.length > 0 &&
		s.label.length <= STAMP_LABEL_MAX &&
		STAMP_COLORS.includes(s.color as StampColor)
	);
}
