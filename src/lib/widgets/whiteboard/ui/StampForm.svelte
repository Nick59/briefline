<script lang="ts">
	import { untrack } from 'svelte';
	import { stampTone } from '#lib/shared/config/tokens/index.ts';
	import { STAMP_COLORS, STAMP_LABEL_MAX, type StampColor } from '#lib/shared/domain/constants.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { Input } from '#lib/shared/ui/primitives/input/index.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import StampPill from './StampPill.svelte';

	interface Props {
		initial?: StampSpec;
		onsubmit: (stamp: StampSpec) => void;
		oncancel?: () => void;
	}

	let { initial, onsubmit, oncancel }: Props = $props();

	const id = $props.id();
	let label = $state(untrack(() => initial?.label ?? ''));
	let color = $state<StampColor>(untrack(() => initial?.color ?? 'gray'));
	const trimmed = $derived(label.trim());

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (trimmed) onsubmit({ label: trimmed, color });
	}
</script>

<form class="space-y-3" onsubmit={submit}>
	<Field label="Label" for="{id}-label">
		<Input id="{id}-label" bind:value={label} maxlength={STAMP_LABEL_MAX} autocomplete="off" />
	</Field>
	<div role="group" aria-label="Color" class="flex flex-wrap gap-1.5">
		{#each STAMP_COLORS as option (option)}
			<button
				type="button"
				aria-label={option}
				aria-pressed={color === option}
				class={cn(
					'size-6 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
					stampTone[option].swatch,
					color === option && 'ring-2 ring-ring ring-offset-2 ring-offset-popover'
				)}
				onclick={() => (color = option)}
			></button>
		{/each}
	</div>
	<div class="flex items-center justify-between gap-2">
		<StampPill label={trimmed || 'Preview'} {color} />
		<div class="flex gap-2">
			{#if oncancel}
				<Button type="button" variant="outline" size="sm" onclick={oncancel}>Cancel</Button>
			{/if}
			<Button type="submit" size="sm" disabled={!trimmed}>Save</Button>
		</div>
	</div>
</form>
