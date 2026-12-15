<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import type { NodeProps } from '@xyflow/svelte';
	import { boardBadgeTone } from '#lib/shared/config/tokens/index.ts';
	import { BOARD_BADGE_LABELS, type BoardBadge } from '#lib/shared/domain/constants.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import type { BoardNodeData } from '../model/nodes.ts';

	let { data }: NodeProps & { data: BoardNodeData } = $props();
	const code = $derived(data.item.text as BoardBadge);
	const label = $derived(BOARD_BADGE_LABELS[code]);
</script>

<div class="group relative">
	<ToneBadge tone={boardBadgeTone[code]} size="md">{label}</ToneBadge>
	{#if data.editable}
		<Button
			variant="ghost"
			size="icon-xs"
			class="nodrag absolute -top-2 -right-2 size-4 rounded-full bg-card opacity-0 shadow-sm group-focus-within:opacity-100 group-hover:opacity-100"
			aria-label="Remove the {label} badge"
			onclick={() => data.onremove?.(data.item.id)}
		>
			<XIcon />
		</Button>
	{/if}
</div>
