import type {
	Effort,
	Priority,
	QuestionStatus,
	SpecKind,
	Stage,
	WorkStatus
} from '../constants.ts';
import type { ISODate, ExternalRef, Author } from './common.ts';
import type { TeamTicketing } from './ticketing.ts';

export interface Project {
	id: string;
	teamId: string;
	teamSlug: string;
	key: string;
	name: string;
	description: string;
	ticketing: TeamTicketing;
	position: number;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface Epic {
	specsApprovedAt: ISODate | null;
	specsApprovedBy: Author | null;
	archivedAt: ISODate | null;
	id: string;
	projectId: string;
	key: string;
	title: string;
	summary: string;
	externalRef: ExternalRef | null;
	targetDate: ISODate | null;
	position: number;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export type StageStatuses = Record<Stage, WorkStatus>;

export interface Task {
	id: string;
	epicId: string;
	key: string;
	title: string;
	description: string;
	summary: string;
	priority: Priority;
	assignee: string | null;
	stages: StageStatuses;
	externalRef: ExternalRef | null;
	position: number;
	/** Number of comments on the task. */
	commentCount: number;
	/** Cancelled tasks stay visible but are left out of progress. */
	cancelledAt: ISODate | null;
	/** Blocked tasks refuse stage changes until a person unblocks them. */
	blockedAt: ISODate | null;
	blockedBy: Author | null;
	blockReason: string | null;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface TaskComment {
	id: string;
	taskId: string;
	/** The linked user, with their current name; null for tracker content and internal work. */
	author: { userId: string; name: string } | null;
	/** The agent label (`repo:name`) when an agent wrote it for `author`. */
	agent: string | null;
	/** The external author's name, for content pulled from a tracker. A label only: it grants nothing. */
	authorNickname: string | null;
	/** The internal job behind the comment, such as `ticket-sync`. */
	source: string | null;
	authorKind: 'human' | 'agent' | 'internal' | 'external';
	/** Markdown. */
	body: string;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface HumanBrief {
	summary: string;
	whyItMatters: string;
	whatChanges: string[];
	acceptance: string[];
	risks: string[];
	openQuestions: string[];
	glossary: { term: string; meaning: string }[];
	effort: Effort;
	readingMinutes: number;
	source: string;
	generatedAt: ISODate;
}

export interface Spec {
	id: string;
	/** Null for a project spec. */
	epicId: string | null;
	/** Set only for a project spec. */
	projectId: string | null;
	taskId: string | null;
	title: string;
	kind: SpecKind;
	content: string;
	brief: HumanBrief | null;
	position: number;
	/** Set when a person has opened the spec in the dashboard; cleared when its content changes. */
	viewedAt: ISODate | null;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface QuestionMessage {
	id: string;
	questionId: string;
	author: Author;
	/** Markdown. */
	body: string;
	createdAt: ISODate;
}

export interface EpicQuestion {
	id: string;
	epicId: string;
	position: number;
	/** Markdown. */
	question: string;
	/** Markdown. */
	context: string | null;
	/** Suggested answers. */
	options: string[];
	status: QuestionStatus;
	answer: string | null;
	askedBy: Author;
	answeredBy: Author | null;
	createdAt: ISODate;
	answeredAt: ISODate | null;
	/** Replies to the thread, oldest first. */
	messages: QuestionMessage[];
}

export interface SpecVersion {
	version: number;
	title: string;
	content: string;
	createdAt: ISODate;
	current: boolean;
}

export type SpecSummary = Omit<Spec, 'content' | 'brief'> & { hasBrief: boolean };

export interface StatusCounts {
	todo: number;
	in_progress: number;
	done: number;
	total: number;
	percent: number;
}

export interface Progress {
	stages: Record<Stage, StatusCounts>;
	percent: number;
	status: WorkStatus;
	/** The earliest stage that is not finished, or null when everything shipped. */
	currentStage: Stage | null;
}

export interface EpicSummary extends Epic {
	progress: Progress;
	taskCount: number;
	openQuestions: number;
	questionCount: number;
	/** True when the epic has specs, so its tasks need an approval to start. */
	specsRequired: boolean;
}

export interface EpicDetail extends Epic {
	project: Pick<Project, 'id' | 'key' | 'name' | 'teamSlug'>;
	progress: Progress;
	tasks: Task[];
	specs: SpecSummary[];
	questions: EpicQuestion[];
	openQuestions: number;
	questionCount: number;
	/** True when the epic has specs, so its tasks need an approval to start. */
	specsRequired: boolean;
}

export interface ProjectSummary extends Project {
	epicCount: number;
	progress: Progress;
}

export interface TaskDetail extends Task {
	epic: Pick<
		Epic,
		'id' | 'key' | 'title' | 'projectId' | 'externalRef' | 'specsApprovedAt' | 'specsApprovedBy'
	>;
	project: Pick<Project, 'id' | 'key' | 'name' | 'teamSlug'>;
	specs: SpecSummary[];
	comments: TaskComment[];
}
