<script lang="ts">
	import BellIcon from '@lucide/svelte/icons/bell';
	import type { Task, TaskReminder } from '#lib/shared/domain/types.ts';
	import * as DropdownMenu from '#lib/shared/ui/primitives/dropdown-menu/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { PRESET_LABELS, presetTime, type ReminderPreset } from '../model/presets.ts';
	import CustomReminderDialog from './CustomReminderDialog.svelte';

	interface Props {
		task: Task;
		reminder: TaskReminder | null;
	}

	let { task, reminder }: Props = $props();
	let customOpen = $state(false);

	const when = $derived(
		reminder
			? new Date(reminder.remindAt).toLocaleString(undefined, {
					month: 'short',
					day: 'numeric',
					hour: '2-digit',
					minute: '2-digit'
				})
			: null
	);

	const set = (remindAt: Date) =>
		runOperation(
			'set_task_reminder',
			{ task: task.id, remindAt: remindAt.toISOString() },
			{ success: 'Reminder set' }
		);

	const clear = () =>
		runOperation(
			'set_task_reminder',
			{ task: task.id, remindAt: null },
			{ success: 'Reminder cleared' }
		);
</script>

{#if !task.cancelledAt}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline" size="sm">
					<BellIcon />{when ? `Reminder · ${when}` : 'Remind me'}
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end">
			{#each Object.entries(PRESET_LABELS) as [preset, label] (preset)}
				<DropdownMenu.Item onSelect={() => set(presetTime(preset as ReminderPreset, new Date()))}>
					{label}
				</DropdownMenu.Item>
			{/each}
			<DropdownMenu.Item onSelect={() => (customOpen = true)}>Custom…</DropdownMenu.Item>
			{#if reminder}
				<DropdownMenu.Separator />
				<DropdownMenu.Item onSelect={clear}>Clear reminder</DropdownMenu.Item>
			{/if}
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	<CustomReminderDialog bind:open={customOpen} {task} />
{/if}
