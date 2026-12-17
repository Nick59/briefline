import { z } from 'zod';

const PAST_GRACE_MS = 60_000;
const MAX_AHEAD_MS = 366 * 24 * 60 * 60 * 1000;

export const reminderSchema = z.object({
	remindAt: z.iso
		.datetime()
		.describe('When to remind you, ISO 8601 UTC (e.g. 2026-12-20T09:00:00Z)')
		.refine((value) => Date.parse(value) >= Date.now() - PAST_GRACE_MS, 'remindAt is in the past')
		.refine(
			(value) => Date.parse(value) <= Date.now() + MAX_AHEAD_MS,
			'remindAt is over a year away'
		)
		.transform((value) => new Date(value).toISOString())
});

export type ReminderInput = z.input<typeof reminderSchema>;
