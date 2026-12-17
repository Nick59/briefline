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
			'Matches project, epic and task keys, linked ticket keys (SOFT1-693, #123) and titles; exact keys first. Each hit carries its dashboard path.',
		input: z.object({
			query: z.string().trim().min(1).max(100).describe('Key, linked ticket number or title text'),
			limit: z.coerce.number().int().min(1).max(20).default(8).describe('Max hits (default 8)')
		}),
		run: (app, { query, limit }) => app.search.find(query, limit)
	})
];
