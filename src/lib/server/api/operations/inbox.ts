import { z } from 'zod';
import { project } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const inboxOperations: Operation[] = [
	defineOperation({
		name: 'get_inbox',
		method: 'GET',
		path: '/inbox',
		tag: 'Inbox',
		summary: 'Tasks and epics that others changed since you last acknowledged them',
		description:
			'Items others changed since you last acknowledged them, oldest first, each with `changes`, `seq`, `ackedBy` and `assignee`. Act on them, then ack_inbox with the `seq` (how_to inbox).',
		input: z.object({ project: project.optional() }),
		run: (app, { project }, { actor }) => app.inbox.list(actor, project)
	}),
	defineOperation({
		name: 'ack_inbox',
		method: 'POST',
		path: '/inbox/ack',
		tag: 'Inbox',
		summary: 'Acknowledge inbox items once handled',
		description:
			'Pass `{ item, seq }` with the `seq` from get_inbox; a plain key acknowledges to the latest change. Safe to repeat; an unknown key fails and acknowledges nothing.',
		input: z.object({
			items: z
				.array(
					z.union([
						z.string().min(1),
						z.object({ item: z.string().min(1), seq: z.number().int().min(0) })
					])
				)
				.min(1)
				.describe('Task or epic keys (e.g. PMA-12 or PMA-E1), or { item, seq } objects')
		}),
		run: (app, { items }, { actor }) => app.inbox.ack(actor, items)
	}),
	defineOperation({
		name: 'mark_inbox_seen',
		method: 'POST',
		path: '/inbox/seen',
		tag: 'Inbox',
		summary: 'Mark inbox items seen by the person',
		description:
			'Clears items from the person inbox up to their latest change; agents still see them until they acknowledge. Returns `acknowledged`: the keys whose acknowledgement advanced.',
		input: z.object({
			items: z.array(z.string().min(1)).min(1).describe('Task or epic keys (e.g. PMA-12 or PMA-E1)')
		}),
		mcp: { excluded: true },
		run: (app, { items }) => app.inbox.markSeen(items)
	})
];
