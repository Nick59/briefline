import { reminderSchema, type ReminderInput } from '#lib/shared/domain/schemas.ts';
import type { TaskReminder } from '#lib/shared/domain/types.ts';
import { newId, now } from '../../core/ids.ts';
import { currentViewer } from '../../core/viewer.ts';
import { requireTask, type PlanningLookup } from '../planning/lookup.ts';
import type { RemindersRepositories } from './repositories.ts';

export class ReminderService {
	constructor(
		private readonly repos: Pick<RemindersRepositories, 'reminders'>,
		private readonly planning: PlanningLookup
	) {}

	/** Replaces the viewer's reminder on the task, if any. */
	async set(taskRef: string, input: ReminderInput): Promise<TaskReminder> {
		const { remindAt } = reminderSchema.parse(input);
		const { userId } = currentViewer();
		const task = await requireTask(this.planning, taskRef);
		await this.repos.reminders.upsert(newId(), userId, task.id, remindAt, now());
		return (await this.repos.reminders.forTask(userId, task.id))!;
	}

	async clear(taskRef: string): Promise<void> {
		const { userId } = currentViewer();
		const task = await requireTask(this.planning, taskRef);
		await this.repos.reminders.delete(userId, task.id);
	}

	async forTask(taskRef: string): Promise<TaskReminder | null> {
		const { userId } = currentViewer();
		const task = await requireTask(this.planning, taskRef);
		return this.repos.reminders.forTask(userId, task.id);
	}

	list(): Promise<TaskReminder[]> {
		return this.repos.reminders.listForUser(currentViewer().userId);
	}
}
