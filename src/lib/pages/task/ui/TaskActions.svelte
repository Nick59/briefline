<script lang="ts">
	import { page } from '$app/state';
	import type { Task, TaskReminder } from '#lib/shared/domain/types.ts';
	import { BlockTaskButton } from '#lib/features/block-task/index.ts';
	import { CancelTaskButton } from '#lib/features/cancel-task/index.ts';
	import { PinTaskButton } from '#lib/features/pin-task/index.ts';
	import { TaskReminderButton } from '#lib/features/task-reminder/index.ts';

	let { task, reminder }: { task: Task; reminder: TaskReminder | null } = $props();
	const teams = $derived((page.data.teams ?? []) as { id: string; name: string }[]);
</script>

<TaskReminderButton {task} {reminder} />
<PinTaskButton {task} {teams} />
<BlockTaskButton {task} />
<CancelTaskButton {task} />
