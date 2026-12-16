<script lang="ts">
	import { SvelteFlow, type Viewport } from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import type { BoardItem } from '#lib/shared/domain/types.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { toNodes, type ItemEdit } from '../model/nodes.ts';
	import StampNode from './StampNode.svelte';
	import TaskNode from './TaskNode.svelte';
	import TextNode from './TextNode.svelte';

	interface Props {
		items: BoardItem[];
		editable?: boolean;
		onmove?: (id: string, x: number, y: number) => void;
		onedit?: (id: string, patch: ItemEdit) => void;
		onremove?: (id: string) => void;
		onresize?: (id: string, width: number, height: number) => void;
		onpaneclick?: () => void;
		/** Opens here instead of fitting all cards. */
		initialViewport?: Viewport;
		onmoveend?: (viewport: Viewport) => void;
		class?: string;
	}

	let {
		items,
		editable = false,
		onmove,
		onedit,
		onremove,
		onresize,
		onpaneclick,
		initialViewport,
		onmoveend,
		class: className
	}: Props = $props();

	const nodeTypes = { task: TaskNode, text: TextNode, stamp: StampNode };
	let nodes = $derived.by(() => toNodes(items, { editable, onedit, onremove, onresize }));
</script>

<SvelteFlow
	bind:nodes
	{nodeTypes}
	fitView={!initialViewport}
	{initialViewport}
	fitViewOptions={{ maxZoom: 1 }}
	minZoom={0.1}
	maxZoom={2}
	nodesDraggable={editable}
	nodesConnectable={false}
	elementsSelectable={editable}
	panOnDrag={editable}
	zoomOnScroll={editable}
	zoomOnPinch={editable}
	zoomOnDoubleClick={false}
	preventScrolling={editable}
	proOptions={{ hideAttribution: true }}
	onpaneclick={() => onpaneclick?.()}
	onmoveend={(_, viewport) => onmoveend?.(viewport)}
	onnodedragstop={({ targetNode }) =>
		targetNode && onmove?.(targetNode.id, targetNode.position.x, targetNode.position.y)}
	class={cn('[--xy-background-color:var(--muted)] motion-reduce:[&_*]:transition-none', className)}
/>
