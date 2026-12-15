import type { Node } from '@xyflow/svelte';
import type { BoardItem } from '#lib/shared/domain/types.ts';

export interface NodeActions {
	editable: boolean;
	onedit?: (id: string, text: string) => void;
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
