<script lang="ts">
	import type { Task } from '#lib/shared/domain/types.ts';
	import { BlockTaskButton } from '#lib/features/block-task/index.ts';
	import { CancelTaskButton } from '#lib/features/cancel-task/index.ts';
	import { PinTaskButton } from '#lib/features/pin-task/index.ts';

	let { task, teamId }: { task: Task; teamId: string } = $props();
</script>

<PinTaskButton {task} {teamId} />
<BlockTaskButton {task} />
<CancelTaskButton {task} />
