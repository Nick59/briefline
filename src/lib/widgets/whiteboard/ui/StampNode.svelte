<script lang="ts">
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NodeProps } from '@xyflow/svelte';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { DEFAULT_STAMP_SIZE } from '#lib/shared/domain/constants.ts';
	import type { BoardNodeData } from '../model/nodes.ts';
	import StampPill from './StampPill.svelte';
	import StampPopover from './StampPopover.svelte';

	let { data }: NodeProps & { data: BoardNodeData } = $props();
	const label = $derived(data.item.text ?? '');
	const color = $derived(data.item.color!);
	const size = $derived(data.item.size ?? DEFAULT_STAMP_SIZE);
</script>

<div class="group relative">
	<StampPill {label} {color} {size} />
	{#if data.editable}
		<div
			class="nodrag absolute -top-3 -right-3 flex rounded-full bg-card opacity-0 shadow-sm group-focus-within:opacity-100 group-hover:opacity-100"
		>
			<StampPopover
				initial={{ label, color }}
				{size}
				onsize={(next) => data.onedit?.(data.item.id, { size: next })}
				onsubmit={(stamp) => data.onedit?.(data.item.id, { text: stamp.label, color: stamp.color })}
			>
				{#snippet trigger({ props })}
					<Button {...props} variant="ghost" size="icon-xs" aria-label="Edit the {label} stamp">
						<PencilIcon />
					</Button>
				{/snippet}
			</StampPopover>
			<Button
				variant="ghost"
				size="icon-xs"
				aria-label="Remove the {label} stamp"
				onclick={() => data.onremove?.(data.item.id)}
			>
				<XIcon />
			</Button>
		</div>
	{/if}
</div>
