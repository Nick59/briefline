<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import {
		STATUS_LABELS,
		WORK_STATUSES,
		STAGE_LABELS,
		type Stage
	} from '#lib/shared/domain/constants.ts';
	import type { Task } from '#lib/shared/domain/types.ts';
	import { statusTone, toneClasses } from '#lib/shared/config/tokens/index.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { StatusIcon, StageIcon } from '#lib/entities/work-status/index.ts';
	import { moveTask } from '../model/move-task.ts';

	let {
		task,
		stage,
		disabled = false,
		disabledReason
	}: { task: Task; stage: Stage; disabled?: boolean; disabledReason?: string } = $props();

	const current = $derived(task.stages[stage]);
	const tone = $derived(toneClasses[statusTone[current]]);
</script>

<div
	title={disabled ? disabledReason : undefined}
	class={cn(
		'flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 pl-3 transition-colors',
		tone.border,
		tone.soft,
		'text-foreground'
	)}
>
	<span class="flex items-center gap-2 text-sm font-medium"
		><StageIcon {stage} />{STAGE_LABELS[stage]}</span
	>
	<div
		class="flex max-w-full flex-wrap rounded-md bg-muted p-0.5 max-sm:w-full"
		role="radiogroup"
		aria-label="{STAGE_LABELS[stage]} status"
	>
		{#each WORK_STATUSES as status (status)}
			{@const active = task.stages[stage] === status}
			<Button
				variant="ghost"
				type="button"
				role="radio"
				aria-checked={active}
				{disabled}
				class={cn(
					'h-auto min-h-8 flex-auto gap-1 rounded px-1 py-1 text-xs font-normal sm:gap-1.5 sm:px-2 pointer-coarse:min-h-11',
					active
						? cn('bg-card font-medium shadow-xs', toneClasses[statusTone[status]].text)
						: 'text-muted-foreground hover:text-foreground'
				)}
				onclick={() => !active && moveTask(task.id, stage, status)}
			>
				<StatusIcon {status} size={12} />
				{STATUS_LABELS[status]}
			</Button>
		{/each}
	</div>
</div>
