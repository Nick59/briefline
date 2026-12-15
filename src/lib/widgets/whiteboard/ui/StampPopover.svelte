<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { stampTone } from '#lib/shared/config/tokens/index.ts';
	import { STAMP_COLORS, STAMP_LABEL_MAX, type StampColor } from '#lib/shared/domain/constants.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { Input } from '#lib/shared/ui/primitives/input/index.ts';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import StampPill from './StampPill.svelte';

	interface Props {
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		submitLabel: 'Place' | 'Save';
		initial?: StampSpec;
		onsubmit: (stamp: StampSpec) => void;
		footer?: Snippet<[{ close: () => void }]>;
		contentProps?: ComponentProps<typeof Popover.Content>;
	}

	let { trigger, submitLabel, initial, onsubmit, footer, contentProps }: Props = $props();

	const id = $props.id();
	let open = $state(false);
	let label = $state('');
	let color = $state<StampColor>('gray');
	const trimmed = $derived(label.trim());

	// Reset the fields each time the popover opens, so a cancelled edit leaves no trace.
	function onOpenChange(next: boolean) {
		if (next) {
			label = initial?.label ?? '';
			color = initial?.color ?? 'gray';
		}
		open = next;
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!trimmed) return;
		onsubmit({ label: trimmed, color });
		open = false;
	}
</script>

<Popover.Root {open} {onOpenChange}>
	<Popover.Trigger>
		{#snippet child({ props })}{@render trigger({ props })}{/snippet}
	</Popover.Trigger>
	<Popover.Content class="nodrag nowheel nopan space-y-3" {...contentProps}>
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
				<Button type="submit" size="sm" disabled={!trimmed}>{submitLabel}</Button>
			</div>
		</form>
		{@render footer?.({ close: () => (open = false) })}
	</Popover.Content>
</Popover.Root>
