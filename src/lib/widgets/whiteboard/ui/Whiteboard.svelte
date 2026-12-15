<script lang="ts">
	import { SvelteFlow } from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import type { BoardItem } from '#lib/shared/domain/types.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { toNodes } from '../model/nodes.ts';
	import BadgeNode from './BadgeNode.svelte';
	import TaskNode from './TaskNode.svelte';
	import TextNode from './TextNode.svelte';

	interface Props {
		items: BoardItem[];
		editable?: boolean;
		onmove?: (id: string, x: number, y: number) => void;
		onedit?: (id: string, text: string) => void;
		onremove?: (id: string) => void;
		class?: string;
	}

	let { items, editable = false, onmove, onedit, onremove, class: className }: Props = $props();

	const nodeTypes = { task: TaskNode, text: TextNode, badge: BadgeNode };
	let nodes = $derived.by(() => toNodes(items, { editable, onedit, onremove }));
</script>

<SvelteFlow
	bind:nodes
	{nodeTypes}
	fitView
	maxZoom={1}
	nodesDraggable={editable}
	nodesConnectable={false}
	elementsSelectable={editable}
	panOnDrag={editable}
	zoomOnScroll={editable}
	zoomOnPinch={editable}
	zoomOnDoubleClick={false}
	preventScrolling={editable}
	proOptions={{ hideAttribution: true }}
	onnodedragstop={({ targetNode }) =>
		targetNode && onmove?.(targetNode.id, targetNode.position.x, targetNode.position.y)}
	class={cn('[--xy-background-color:var(--muted)] motion-reduce:[&_*]:transition-none', className)}
/>
