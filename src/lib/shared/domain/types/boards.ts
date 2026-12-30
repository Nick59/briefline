import type { StampColor, StampSize } from '../constants.ts';
import type { StageStatuses } from './planning.ts';

export interface BoardItem {
	id: string;
	kind: 'task' | 'text' | 'stamp';
	x: number;
	y: number;
	/** Null while the card has its default size. */
	width: number | null;
	height: number | null;
	/** The note on text items, the label on stamp items. */
	text: string | null;
	/** Set on stamp items. */
	color: StampColor | null;
	/** Set on stamp items; null means the default size. */
	size: StampSize | null;
	/** Set on task items. */
	task: {
		key: string;
		title: string;
		projectKey: string;
		teamSlug: string;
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
