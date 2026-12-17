import type { Operation } from '../operation.ts';
import { guideOperations } from './guide.ts';
import { searchOperations } from './search.ts';
import { projectsOperations } from './projects.ts';
import { activityOperations } from './activity.ts';
import { boardsOperations } from './boards.ts';
import { remindersOperations } from './reminders.ts';
import { inboxOperations } from './inbox.ts';
import { sessionsOperations } from './sessions.ts';
import { epicsOperations } from './epics.ts';
import { tasksOperations } from './tasks.ts';
import { commentsOperations } from './comments.ts';
import { attachmentsOperations } from './attachments.ts';
import { questionsOperations } from './questions.ts';
import { specsOperations } from './specs.ts';
import { artifactsOperations } from './artifacts.ts';
import { profileOperations } from './profile.ts';
import { ticketingOperations } from './ticketing.ts';

export const operations: Operation[] = [
	...guideOperations,
	...searchOperations,
	...projectsOperations,
	...activityOperations,
	...inboxOperations,
	...boardsOperations,
	...remindersOperations,
	...sessionsOperations,
	...epicsOperations,
	...tasksOperations,
	...commentsOperations,
	...attachmentsOperations,
	...questionsOperations,
	...specsOperations,
	...artifactsOperations,
	...profileOperations,
	...ticketingOperations
];

export const operationsByName = new Map(operations.map((op) => [op.name, op]));
