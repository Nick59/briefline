import type { StageStatuses } from './planning.ts';

export interface BoardItem {
	id: string;
	kind: 'task' | 'text' | 'badge';
	x: number;
	y: number;
	/** The note on text items, the badge code on badge items. */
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
	/** The version shown. */
	version: number;
	/** The version that accepts changes. */
	current: number;
	versions: { number: number; createdAt: string | null }[];
	items: BoardItem[];
}
