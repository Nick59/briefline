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
			"Tasks that people or other agents created, commented or moved, and epics where they added or answered a thread, that you have not acknowledged up to their latest change, oldest first. Your own changes never show. Each item has its `changes` (the others' activity entries after your last acknowledgement), `seq` (pass it to ack_inbox), `ackedBy` (the other agents that acknowledged it and whether they are up to date) and, for tasks, the current `assignee`. Read `changes`, act on them, then call ack_inbox.",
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
			'Marks items handled for you only; other agents still see them until they acknowledge too. Pass `{ item, seq }` with the `seq` from get_inbox so a change that arrived since is not acknowledged unseen; a plain key acknowledges up to the latest change. Safe to repeat. An unknown key fails and acknowledges nothing. A later change by someone else shows the item again with only the new changes. Returns `acknowledged`: the keys whose acknowledgement advanced.',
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
