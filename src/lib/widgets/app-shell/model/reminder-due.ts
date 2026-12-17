import type { TaskReminder } from '#lib/shared/domain/types.ts';

export const MAX_DELAY_MS = 60 * 60 * 1000;

/** Milliseconds until the next reminder that is still in the future, capped; null when none is. */
export function nextDelay(reminders: TaskReminder[], now: number): number | null {
	let soonest = Infinity;
	for (const { remindAt } of reminders) {
		const at = Date.parse(remindAt);
		if (at > now && at < soonest) soonest = at;
	}
	return soonest === Infinity ? null : Math.min(soonest - now, MAX_DELAY_MS);
}

/** Reminders that came due after `prev` and up to `now`. */
export const newlyDue = (prev: number, now: number, reminders: TaskReminder[]): TaskReminder[] =>
	reminders.filter(({ remindAt }) => {
		const at = Date.parse(remindAt);
		return at > prev && at <= now;
	});

export const isDue = (reminder: TaskReminder, now: number): boolean =>
	Date.parse(reminder.remindAt) <= now;
