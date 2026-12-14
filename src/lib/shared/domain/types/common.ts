export type ISODate = string;

export interface ExternalRef {
	provider: string;
	key: string;
	url: string | null;
}

/** Who made a change: the linked user (current name), the agent label when an agent acted for them, or the internal source. */
export interface Author {
	user: { userId: string; name: string } | null;
	agent: string | null;
	source: string | null;
}

export interface Page<T> {
	items: T[];
	total: number;
}

export interface PageView<T> extends Page<T> {
	page: number;
	pageCount: number;
	pageSize: number;
}
