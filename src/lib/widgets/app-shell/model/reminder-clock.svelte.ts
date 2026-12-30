import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { toast } from 'svelte-sonner';
import type { TaskReminder } from '#lib/shared/domain/types.ts';
import { newlyDue, nextDelay } from './reminder-due.ts';

export const reminderHref = ({ task }: TaskReminder) =>
	resolve('/projects/[team]/[project]/epics/[epic]/tasks/[task]', {
		team: task.teamSlug,
		project: task.projectKey,
		epic: task.epicKey,
		task: task.key
	});

function announce(reminder: TaskReminder) {
	toast(`Reminder: ${reminder.task.key} ${reminder.task.title}`, {
		action: { label: 'Open', onClick: () => goto(reminderHref(reminder)) }
	});
}

/** One shared clock: the sidebar renders twice (desktop and mobile), the timer must run once. */
class ReminderClock {
	now = $state(Date.now());

	/** Ticks at each reminder's due time and toasts the ones that come due; returns the cleanup. */
	watch(reminders: TaskReminder[]): () => void {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			const delay = nextDelay(reminders, Date.now());
			if (delay !== null) timer = setTimeout(tick, delay);
		};
		const tick = () => {
			const previous = this.now;
			this.now = Date.now();
			for (const reminder of newlyDue(previous, this.now, reminders)) announce(reminder);
			schedule();
		};
		this.now = Date.now();
		schedule();
		return () => clearTimeout(timer);
	}
}

export const reminderClock = new ReminderClock();
