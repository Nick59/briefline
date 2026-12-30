import type { ISODate, ExternalRef } from './common.ts';

export interface Activity {
	id: string;
	projectId: string;
	epicId: string | null;
	taskId: string | null;
	/** Null for internal work, which carries a `source` instead. */
	actor: string | null;
	/** The internal job that made the change, such as `ticket-sync`. */
	source: string | null;
	action: string;
	message: string;
	data: Record<string, unknown>;
	/** The external ticket of the task, or of the epic for epic events, when one is linked. */
	ticket?: ExternalRef;
	/** Keys of what moved, for links; each is null once that entity is deleted, and the whole target is null when the project is gone. */
	target: {
		teamSlug: string;
		projectKey: string;
		epicKey: string | null;
		taskKey: string | null;
	} | null;
	/** The agent session that made the change; null for the dashboard, the REST API and older entries. */
	sessionId: string | null;
	createdAt: ISODate;
}

export interface InboxItem {
	id: string;
	kind: 'task' | 'epic';
	key: string;
	title: string;
	/** The epic itself for an epic item. */
	epicKey: string;
	projectKey: string;
	teamSlug: string;
	flaggedAt: string;
	/** Sequence number of the latest change; pass it to ack_inbox. */
	seq: number;
	/** The current assignee of a task item. */
	assignee?: string | null;
	ackedBy: { agent: string; ackedAt: string; upToDate: boolean }[];
	changes: Activity[];
}
