<script lang="ts">
	import { displayKey, displayKeyTitle } from '#lib/shared/domain/display-key.ts';
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import type { EpicDetail, Project } from '#lib/shared/domain/types.ts';
	import { statusTone } from '#lib/shared/config/tokens/index.ts';
	import { daysUntil, formatDate, pluralize } from '#lib/shared/lib/format.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { KeyChip } from '#lib/shared/ui/key-chip/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { ProgressRing } from '#lib/shared/ui/progress/index.ts';
	import { StageBadge, StatusBadge } from '#lib/entities/work-status/index.ts';
	import {
		ExternalTicketBadge,
		ReadinessBadge,
		StageProgressList
	} from '#lib/entities/epic/index.ts';

	import EpicHeaderActions from './EpicHeaderActions.svelte';

	let {
		epic,
		project,
		ticketUrl,
		questionsOpen = $bindable(false),
		focusQuestion = $bindable(null)
	}: {
		epic: EpicDetail;
		project: Project;
		ticketUrl: string | null;
		questionsOpen?: boolean;
		focusQuestion?: string | null;
	} = $props();
	const remaining = $derived(epic.targetDate ? daysUntil(epic.targetDate) : null);
</script>

<div class="space-y-4 sm:space-y-6">
	<PageHeader title={epic.title} class="wrap-anywhere">
		{#snippet eyebrow()}
			<KeyChip value={displayKey(epic)} title={displayKeyTitle(epic)} />
			<StatusBadge status={epic.progress.status} />
			{#if epic.progress.currentStage}<StageBadge
					stage={epic.progress.currentStage}
					variant="dot"
				/>{/if}
			{#if epic.archivedAt}<ToneBadge tone="neutral"
					>Archived since {formatDate(epic.archivedAt, true)}</ToneBadge
				>{/if}
			{#if epic.externalRef}<ExternalTicketBadge ref={epic.externalRef} url={ticketUrl} />{/if}
		{/snippet}
		{#snippet titleAddon()}
			<ReadinessBadge
				openQuestions={epic.openQuestions}
				questionCount={epic.questionCount}
				specsApproved={!epic.specsRequired || !!epic.specsApprovedAt}
				onclick={() => {
					if (epic.openQuestions > 0 || !epic.specsRequired || epic.specsApprovedAt)
						questionsOpen = true;
					else document.getElementById('epic-specs')?.scrollIntoView({ behavior: 'smooth' });
				}}
			/>
		{/snippet}
		{#snippet actions()}
			<EpicHeaderActions {epic} {project} bind:questionsOpen bind:focusQuestion />
		{/snippet}
	</PageHeader>

	<div
		class="grid grid-cols-1 gap-4 rounded-xl border bg-card p-3 sm:gap-6 sm:p-5 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center"
	>
		<div class="flex items-center gap-4">
			<ProgressRing
				value={epic.progress.percent}
				size={64}
				stroke={5}
				tone={statusTone[epic.progress.status]}
			/>
			<div class="text-sm">
				<p class="font-medium">Overall progress</p>
				<p class="text-muted-foreground">
					{pluralize(epic.tasks.filter((t) => !t.cancelledAt).length, 'task')}
				</p>
			</div>
		</div>
		<StageProgressList progress={epic.progress} />
		{#if epic.targetDate}
			<div class="flex flex-wrap items-center gap-2 text-sm lg:flex-col lg:items-end lg:gap-0.5">
				<span class="inline-flex items-center gap-1.5 text-muted-foreground"
					><CalendarIcon class="size-3.5" />Target</span
				>
				<span class="font-medium">{formatDate(epic.targetDate, true)}</span>
				{#if remaining !== null && epic.progress.status !== 'done'}
					<span class={remaining < 0 ? 'text-xs text-danger' : 'text-xs text-muted-foreground'}>
						{remaining < 0 ? `${-remaining} days late` : `${remaining} days left`}
					</span>
				{/if}
			</div>
		{/if}
	</div>
</div>
