import type { StageStatuses } from './planning.ts';

export interface BoardItem {
	id: string;
	kind: 'task' | 'text';
	x: number;
	y: number;
	/** Set on text items. */
	text: string | null;
	/** Set on task items. */
	task: {
		key: string;
		title: string;
		projectKey: string;
		epicKey: string;
		stages: StageStatuses;
	} | null;
}

export interface Board {
	/** `personal` or a team id. */
	board: string;
	items: BoardItem[];
}
