import { z } from 'zod';
import { summarySchema } from '../../modules/sessions/service.ts';
import { pagedResult, ref } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const sessionsOperations: Operation[] = [
	defineOperation({
		name: 'register_agent',
		method: 'POST',
		path: '/agents/register',
		tag: 'Sessions',
		summary: 'Name this MCP session as an agent working in a GitHub project',
		description:
			'Call first. `repo` is owner/repo from `git remote get-url origin`; `name` is optional, see how_to agents. Your actor is `<repo without owner>:<name>`.',
		input: z.object({
			repo: z
				.string()
				.min(1)
				.max(100)
				.regex(/^[\w.-]+(\/[\w.-]+)?$/, 'Use owner/repo')
				.describe('GitHub project, owner/repo'),
			name: z
				.string()
				.regex(/^[\w.-]{1,40}$/, 'Use letters, digits, dot, dash or underscore (max 40)')
				.optional()
				.describe('Default agent'),
			role: z.string().max(200).optional().describe('What this agent does')
		}),
		mcp: { required: ['repo'] },
		run: (app, input) => app.sessions.register(input)
	}),
	defineOperation({
		name: 'get_last_session',
		method: 'GET',
		path: '/sessions/last',
		tag: 'Sessions',
		summary: 'The previous agent session, for context on work already done',
		description:
			'Summary, recap counts and latest activity of the previous session; pass `project` to scope it. Returns `{ session: null, message }` when none.',
		input: z.object({
			project: ref('Only sessions that touched this project').optional(),
			actor: z.string().min(1).optional().describe('Only sessions of this actor (default: any)'),
			activityLimit: z.coerce
				.number()
				.int()
				.min(1)
				.max(100)
				.optional()
				.describe('Activity entries to include, newest first (default 20, max 100)')
		}),
		run: async (app, { project, actor, activityLimit }) => {
			const limit = activityLimit ?? 20;
			const detail = await app.sessions.last({ project, actor, limit });
			if (!detail) return { session: null, message: 'No previous session' };
			return {
				session: detail.session,
				activity: pagedResult(detail.activity, { limit, offset: 0 })
			};
		}
	}),
	defineOperation({
		name: 'set_session_summary',
		method: 'PUT',
		path: '/sessions/summary',
		tag: 'Sessions',
		summary: 'Write the recap of a session',
		description:
			'Short plain-language recap for the user profile (markdown); each call overwrites the previous one. Without `session` it applies to the current session.',
		input: z.object({
			summary: summarySchema.describe('Markdown recap; an empty string clears it'),
			session: z.string().min(1).optional().describe('Session id (default: your current session)')
		}),
		mcp: { required: ['summary'] },
		run: (app, { summary, session }) => app.sessions.setSummary(session, summary)
	})
];
