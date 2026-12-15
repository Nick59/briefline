<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { NEW_NOTE, type StampSpec } from '../model/nodes.ts';
	import PinTaskPicker from './PinTaskPicker.svelte';
	import StampPill from './StampPill.svelte';
	import StampPopover from './StampPopover.svelte';

	interface Props {
		stamps: StampSpec[];
		onpin: (task: string) => void;
		onnote: (text: string) => void;
		onstamp: (stamp: StampSpec) => void;
		class?: string;
	}

	let { stamps, onpin, onnote, onstamp, class: className }: Props = $props();
</script>

<div class={cn('flex flex-col gap-3', className)}>
	<Button variant="outline" class="justify-start" onclick={() => onnote(NEW_NOTE)}>
		<StickyNoteIcon /> Add note
	</Button>
	<PinTaskPicker {onpin} />
	<section class="space-y-2" aria-label="Stamps">
		<h3 class="text-xs font-medium text-muted-foreground">Stamp</h3>
		<StampPopover submitLabel="Place" onsubmit={onstamp}>
			{#snippet trigger({ props })}
				<Button {...props} variant="outline" class="w-full justify-start"
					><PlusIcon /> New stamp</Button
				>
			{/snippet}
		</StampPopover>
		<ul class="flex flex-col items-start gap-1.5">
			{#each stamps as stamp (`${stamp.color}:${stamp.label}`)}
				<li class="max-w-full">
					<button
						type="button"
						class="max-w-full rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
						aria-label="Place the {stamp.label} stamp"
						onclick={() => onstamp(stamp)}
					>
						<StampPill label={stamp.label} color={stamp.color} />
					</button>
				</li>
			{/each}
		</ul>
	</section>
</div>
