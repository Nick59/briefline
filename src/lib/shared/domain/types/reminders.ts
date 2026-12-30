export interface TaskReminder {
	taskId: string;
	/** ISO UTC time the reminder comes due. */
	remindAt: string;
	task: { key: string; title: string; epicKey: string; projectKey: string; teamSlug: string };
}
