import type { ReminderRepository } from './repository.ts';

/** The repositories of the Reminders slice. Only Reminders services may hold them. */
export interface RemindersRepositories {
	reminders: ReminderRepository;
}
