<script lang="ts">
	import BellIcon from '@lucide/svelte/icons/bell';
	import XIcon from '@lucide/svelte/icons/x';
	import { page } from '$app/state';
	import type { TaskReminder } from '#lib/shared/domain/types.ts';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { reminderClock, reminderHref } from '../model/reminder-clock.svelte.ts';
	import { isDue } from '../model/reminder-due.ts';

	let { onnavigate }: { onnavigate?: () => void } = $props();

	const due = $derived(
		((page.data.reminders ?? []) as TaskReminder[]).filter((r) => isDue(r, reminderClock.now))
	);

	// The root page owns a `run` action on every signed-in route.
	const dismiss = (reminder: TaskReminder) =>
		runOperation(
			'set_task_reminder',
			{ task: reminder.taskId, remindAt: null },
			{ action: '/?/run' }
		);
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				class="relative"
				aria-label={due.length ? `Reminders, ${due.length} due` : 'Reminders'}
			>
				<BellIcon />
				{#if due.length}
					<span
						class="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 font-medium text-primary-foreground"
						aria-hidden="true">{due.length}</span
					>
				{/if}
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="start"
		collisionPadding={8}
		class="max-h-(--bits-popover-content-available-height) w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-2"
	>
		{#if due.length === 0}
			<p class="px-2 py-3 text-center text-sm text-muted-foreground">No reminders due</p>
		{:else}
			<ul class="grid gap-0.5">
				{#each due as reminder (reminder.taskId)}
					<li class="flex items-center gap-1 rounded-md hover:bg-accent">
						<a
							href={reminderHref(reminder)}
							onclick={onnavigate}
							class="grid min-w-0 flex-1 gap-0.5 rounded-md px-2 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-ring"
						>
							<span class="truncate"
								><span class="font-medium">{reminder.task.key}</span> {reminder.task.title}</span
							>
							<RelativeTime value={reminder.remindAt} class="text-xs text-muted-foreground" />
						</a>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="Dismiss reminder {reminder.task.key}"
							onclick={() => dismiss(reminder)}
						>
							<XIcon />
						</Button>
					</li>
				{/each}
			</ul>
		{/if}
	</Popover.Content>
</Popover.Root>
