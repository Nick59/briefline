import type { ISODate } from './common.ts';

export interface SessionRecap {
	stageChanges: number;
	/** Tasks whose last stage (deploy) was moved to done. */
	tasksDone: number;
	tasksCreated: number;
	epicsCreated: number;
	specsAdded: number;
	specsUpdated: number;
	threadsOpened: number;
	replies: number;
	answers: number;
	images: number;
}

export interface SessionSummary {
	id: string;
	actor: string;
	clientName: string | null;
	clientVersion: string | null;
	/** The GitHub project (owner/repo) the agent registered for. */
	repo: string | null;
	/** The role name the agent registered with. */
	name: string | null;
	role: string | null;
	/** Markdown recap written by the agent. */
	summary: string | null;
	startedAt: ISODate;
	lastSeenAt: ISODate;
	endedAt: ISODate | null;
	activityCount: number;
	projects: { id: string; teamSlug: string; key: string; name: string }[];
	recap: SessionRecap;
}
