<script lang="ts">
	import BanIcon from '@lucide/svelte/icons/ban';
	import { StageIcon } from '#lib/entities/work-status/index.ts';
	import { stageTone, toneClasses } from '#lib/shared/config/tokens/index.ts';
	import { STAGES, STAGE_LABELS, type Stage } from '#lib/shared/domain/constants.ts';
	import type { EpicDetail } from '#lib/shared/domain/types.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import * as Select from '#lib/shared/ui/primitives/select/index.js';

	interface Props {
		stage: Stage | 'cancelled';
		counts: EpicDetail['progress']['stages'];
		cancelledCount: number;
	}

	let { stage = $bindable(), counts, cancelledCount }: Props = $props();
</script>

{#snippet stageLabel(value: Stage | 'cancelled')}
	{#if value === 'cancelled'}
		<BanIcon class="size-4" aria-hidden="true" />
		<span class="font-medium">Cancelled</span>
		<span class="font-mono text-[11px] text-muted-foreground tabular-nums">{cancelledCount}</span>
	{:else}
		<StageIcon stage={value} />
		<span class="font-medium">{STAGE_LABELS[value]}</span>
		<span class={cn('font-mono text-[11px] tabular-nums', toneClasses[stageTone[value]].text)}>
			{counts[value].done}/{counts[value].total}
		</span>
	{/if}
{/snippet}

<Select.Root type="single" bind:value={() => stage, (value) => (stage = value as Props['stage'])}>
	<Select.Trigger
		aria-label="Board stage"
		class="max-w-full gap-3 bg-card px-3 data-[size=default]:h-11 sm:hidden"
	>
		<span class="flex items-center gap-2">{@render stageLabel(stage)}</span>
	</Select.Trigger>
	<Select.Content align="start" class="sm:hidden">
		{#each STAGES as value (value)}
			<Select.Item {value} label={STAGE_LABELS[value]} class="min-h-11 px-2">
				{@render stageLabel(value)}
			</Select.Item>
		{/each}
		{#if cancelledCount > 0}
			<Select.Item value="cancelled" label="Cancelled" class="min-h-11 px-2">
				{@render stageLabel('cancelled')}
			</Select.Item>
		{/if}
	</Select.Content>
</Select.Root>
