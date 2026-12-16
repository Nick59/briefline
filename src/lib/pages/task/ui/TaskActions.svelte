<script lang="ts">
	import { page } from '$app/state';
	import type { Task } from '#lib/shared/domain/types.ts';
	import { BlockTaskButton } from '#lib/features/block-task/index.ts';
	import { CancelTaskButton } from '#lib/features/cancel-task/index.ts';
	import { PinTaskButton } from '#lib/features/pin-task/index.ts';

	let { task }: { task: Task } = $props();
	const teams = $derived((page.data.teams ?? []) as { id: string; name: string }[]);
</script>

<PinTaskButton {task} {teams} />
<BlockTaskButton {task} />
<CancelTaskButton {task} />
