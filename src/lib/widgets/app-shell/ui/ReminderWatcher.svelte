<script lang="ts">
	import { page } from '$app/state';
	import type { TaskReminder } from '#lib/shared/domain/types.ts';
	import { reminderClock } from '../model/reminder-clock.svelte.ts';

	const reminders = $derived((page.data.reminders ?? []) as TaskReminder[]);

	$effect(() => reminderClock.watch(reminders));
</script>
