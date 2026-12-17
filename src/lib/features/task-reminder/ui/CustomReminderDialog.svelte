<script lang="ts">
	import { untrack } from 'svelte';
	import type { Task } from '#lib/shared/domain/types.ts';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { presetTime, toLocalInput } from '../model/presets.ts';

	interface Props {
		open: boolean;
		task: Task;
	}

	let { open = $bindable(), task }: Props = $props();
	let value = $state('');
	let error = $state('');
	let busy = $state(false);
	let min = $state('');

	$effect(() => {
		if (!open) return;
		untrack(() => {
			const now = new Date();
			value = toLocalInput(presetTime('tomorrow', now));
			min = toLocalInput(now);
			error = '';
		});
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const at = new Date(value);
		if (!value || Number.isNaN(at.getTime())) return (error = 'Pick a date and time.');
		if (at.getTime() <= Date.now()) return (error = 'Pick a time in the future.');
		error = '';
		busy = true;
		const outcome = await runOperation(
			'set_task_reminder',
			{ task: task.id, remindAt: at.toISOString() },
			{ success: 'Reminder set' }
		);
		busy = false;
		if (outcome.ok) open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<form class="grid gap-4" onsubmit={submit}>
			<Dialog.Header class="pr-10">
				<Dialog.Title>Remind me about {task.key}</Dialog.Title>
				<Dialog.Description>Only you see this reminder.</Dialog.Description>
			</Dialog.Header>
			<Field label="Remind me at" for="reminder-at">
				<Input id="reminder-at" type="datetime-local" bind:value {min} />
			</Field>
			{#if error}<p role="alert" class="text-sm text-destructive">{error}</p>{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={busy}>Save</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
