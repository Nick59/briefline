import { z } from 'zod';
import { PRIORITIES, QUESTION_STATUSES, SPEC_KINDS, STAGES, WORK_STATUSES } from '../constants.ts';

const stage = z.enum(STAGES);
const workStatus = z.enum(WORK_STATUSES);
const perStage = <T extends z.ZodType>(value: T) =>
	z.object({ dev: value, test: value, deploy: value });

const user = z.object({ userId: z.string(), name: z.string() });
const author = z.object({
	user: user.nullable(),
	agent: z.string().nullable(),
	source: z.string().nullable()
});
const externalRef = z.object({ provider: z.string(), key: z.string(), url: z.string().nullable() });
const mappedState = z.object({ id: z.string(), name: z.string() });

const statusCounts = z.object({
	todo: z.number(),
	in_progress: z.number(),
	done: z.number(),
	total: z.number(),
	percent: z.number()
});

const progress = z.object({
	stages: perStage(statusCounts),
	percent: z.number(),
	status: workStatus,
	currentStage: stage.nullable().describe('Earliest unfinished stage; null when everything shipped')
});

const ticketing = z.object({
	connectionId: z.string().nullable(),
	provider: z.string().nullable(),
	target: z.record(z.string(), z.string()),
	statusMapping: z.object({
		not_started: mappedState.optional(),
		dev: mappedState.optional(),
		test: mappedState.optional(),
		deploy: mappedState.optional(),
		done: mappedState.optional()
	}),
	autoSync: z.boolean(),
	autoPull: z.boolean(),
	pullMinutes: z.union([z.literal(5), z.literal(10)])
});

const project = z.object({
	id: z.string(),
	teamId: z.string(),
	teamSlug: z.string(),
	key: z.string(),
	name: z.string(),
	description: z.string(),
	ticketing,
	position: z.number(),
	createdAt: z.string(),
	updatedAt: z.string()
});
const projectRef = project.pick({ id: true, teamSlug: true, key: true, name: true });

const epic = z.object({
	specsApprovedAt: z.string().nullable(),
	specsApprovedBy: author.nullable(),
	archivedAt: z.string().nullable(),
	id: z.string(),
	projectId: z.string(),
	key: z.string(),
	title: z.string(),
	summary: z.string(),
	externalRef: externalRef.nullable(),
	targetDate: z.string().nullable(),
	position: z.number(),
	createdAt: z.string(),
	updatedAt: z.string()
});

const task = z.object({
	id: z.string(),
	epicId: z.string(),
	key: z.string(),
	title: z.string(),
	description: z.string(),
	summary: z.string(),
	priority: z.enum(PRIORITIES),
	assignee: z.string().nullable(),
	stages: perStage(workStatus),
	externalRef: externalRef.nullable(),
	position: z.number(),
	commentCount: z.number(),
	cancelledAt: z.string().nullable(),
	blockedAt: z.string().nullable(),
	blockedBy: author.nullable(),
	blockReason: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string()
});

const taskComment = z.object({
	id: z.string(),
	taskId: z.string(),
	author: user.nullable(),
	agent: z.string().nullable(),
	authorNickname: z.string().nullable(),
	source: z.string().nullable(),
	authorKind: z.enum(['human', 'agent', 'internal', 'external']),
	body: z.string(),
	createdAt: z.string(),
	updatedAt: z.string()
});

const specSummary = z.object({
	id: z.string(),
	epicId: z.string().nullable(),
	projectId: z.string().nullable(),
	taskId: z.string().nullable(),
	title: z.string(),
	kind: z.enum(SPEC_KINDS),
	position: z.number(),
	viewedAt: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
	hasBrief: z.boolean()
});

const questionMessage = z.object({
	id: z.string(),
	questionId: z.string(),
	author,
	body: z.string(),
	createdAt: z.string()
});

const epicQuestion = z.object({
	id: z.string(),
	epicId: z.string(),
	position: z.number(),
	question: z.string(),
	context: z.string().nullable(),
	options: z.array(z.string()),
	status: z.enum(QUESTION_STATUSES),
	answer: z.string().nullable(),
	askedBy: author,
	answeredBy: author.nullable(),
	createdAt: z.string(),
	answeredAt: z.string().nullable(),
	messages: z.array(questionMessage)
});

const specsRequired = z
	.boolean()
	.describe('The epic has specs, so its tasks need an approval to start');

export const projectSummaryResult = project.extend({ epicCount: z.number(), progress });

export const epicSummaryResult = epic.extend({
	progress,
	taskCount: z.number(),
	openQuestions: z.number(),
	questionCount: z.number(),
	specsRequired
});

export const epicDetailResult = epic.extend({
	project: projectRef,
	progress,
	tasks: z.array(task),
	specs: z.array(specSummary),
	questions: z.array(epicQuestion),
	openQuestions: z.number(),
	questionCount: z.number(),
	specsRequired
});

export const taskDetailResult = task.extend({
	epic: epic.pick({
		id: true,
		key: true,
		title: true,
		projectId: true,
		externalRef: true,
		specsApprovedAt: true,
		specsApprovedBy: true
	}),
	project: projectRef,
	specs: z.array(specSummary),
	comments: z.array(taskComment)
});

export const projectDetailResult = project.extend({
	epics: z.array(epicSummaryResult),
	specs: z.array(specSummary)
});

export const projectListResult = z.array(projectSummaryResult);
