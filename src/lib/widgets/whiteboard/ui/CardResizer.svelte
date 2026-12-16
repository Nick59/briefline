<script lang="ts">
	import { NodeResizeControl } from '@xyflow/svelte';
	import { BOARD_SIZE_MIN } from '#lib/shared/domain/schemas.ts';

	interface Props {
		visible: boolean;
		onresize: (width: number, height: number) => void;
	}

	let { visible, onresize }: Props = $props();
</script>

<!-- One corner handle: dragging from a top or left edge would also move the node. -->
{#if visible}
	<NodeResizeControl
		position="bottom-right"
		minWidth={BOARD_SIZE_MIN.width}
		minHeight={BOARD_SIZE_MIN.height}
		class="size-2.5! rounded-sm border-ring! bg-background!"
		onResizeEnd={(_, { width, height }) => onresize(Math.round(width), Math.round(height))}
	/>
{/if}
