<script lang="ts">
	import { untrack } from 'svelte';
	import LockKeyholeIcon from '@lucide/svelte/icons/lock-keyhole';
	import type { EpicDetail } from '#lib/shared/domain/types.ts';
	import type { Stage } from '#lib/shared/domain/constants.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { initialStage, PhoneStageSelect, StageBoard } from '#lib/widgets/stage-board/index.ts';

	let { epic, needsApproval }: { epic: EpicDetail; needsApproval: boolean } = $props();
	let stage = $state<Stage | 'cancelled'>(untrack(() => initialStage(epic.progress)));
	const cancelledCount = $derived(epic.tasks.filter((task) => task.cancelledAt).length);
	const boardLocked = $derived(needsApproval || epic.openQuestions > 0);
	const boardLockReason = $derived(
		needsApproval && epic.openQuestions > 0
			? 'Approve specs and resolve open threads before starting tasks.'
			: needsApproval
				? 'Approve specs before starting tasks.'
				: 'Resolve open threads before starting tasks.'
	);
</script>

<Section title="Board">
	{#snippet actions()}
		{#if boardLocked}
			<span
				role="status"
				title={boardLockReason}
				class="hidden items-center gap-1.5 rounded-md border bg-muted/50 px-2 py-1 text-xs font-medium text-muted-foreground sm:inline-flex"
			>
				<LockKeyholeIcon class="size-3.5" aria-hidden="true" />Tasks locked
			</span>
		{/if}
		<PhoneStageSelect bind:stage counts={epic.progress.stages} {cancelledCount} />
	{/snippet}
	{#if boardLocked}
		<p class="text-xs text-muted-foreground">
			<span class="font-medium sm:hidden">Tasks locked. </span>{boardLockReason} Work already in progress
			can continue.
		</p>
	{/if}
	<StageBoard {epic} bind:stage />
</Section>
