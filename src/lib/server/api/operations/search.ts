import { z } from 'zod';
import { defineOperation, type Operation } from '../operation.ts';

export const searchOperations: Operation[] = [
	defineOperation({
		name: 'find_tickets',
		method: 'GET',
		path: '/tickets/search',
		tag: 'Search',
		summary: 'Find tasks, epics and projects by key, linked ticket number or title',
		description:
			'The query is matched case-insensitively, in this order: a project key (SHOP), an epic key (SHOP-E3), a task key (SHOP-15), the key of a linked external ticket (e.g. SOFT1-693 or #123), then task titles and key prefixes. Exact key matches come first. Each hit carries the dashboard path.',
		input: z.object({
			query: z.string().trim().min(1).max(100).describe('Key, linked ticket number or title text'),
			limit: z.coerce.number().int().min(1).max(20).default(8).describe('Max hits (default 8)')
		}),
		run: (app, { query, limit }) => app.search.find(query, limit)
	})
];
