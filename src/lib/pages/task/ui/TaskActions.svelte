<script lang="ts">
	import { page } from '$app/state';
	import type { Task } from '#lib/shared/domain/types.ts';
	import { BlockTaskButton } from '#lib/features/block-task/index.ts';
	import { CancelTaskButton } from '#lib/features/cancel-task/index.ts';
	import { PinTaskButton } from '#lib/features/pin-task/index.ts';

	let { task, teamId }: { task: Task; teamId: string } = $props();
	const teams = $derived((page.data.teams ?? []) as { id: string; name: string }[]);
	const team = $derived({ id: teamId, name: teams.find((t) => t.id === teamId)?.name ?? 'Team' });
</script>

<PinTaskButton {task} {team} />
<BlockTaskButton {task} />
<CancelTaskButton {task} />
