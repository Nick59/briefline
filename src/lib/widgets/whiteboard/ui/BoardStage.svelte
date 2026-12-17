<script lang="ts">
	import PinIcon from '@lucide/svelte/icons/pin';
	import { useSvelteFlow } from '@xyflow/svelte';
	import { nextSlot, type SlotKind } from '#lib/shared/domain/board-layout.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import type { BoardModel } from '../model/board.svelte.ts';
	import { isStamp, STAMP_MIME } from '../model/nodes.ts';
	import BoardToolbar from './BoardToolbar.svelte';
	import NoteDialog from './NoteDialog.svelte';
	import PinTaskPicker from './PinTaskPicker.svelte';
	import Whiteboard from './Whiteboard.svelte';

	interface Props {
		board: BoardModel;
	}

	let { board }: Props = $props();

	// zoomIn and zoomOut from useSvelteFlow are bound to the provider's placeholder store, so they never act.
	const { screenToFlowPosition, getZoom, setZoom, fitView, getInternalNode } = useSvelteFlow();
	const ZOOM_STEP = 1.2;
	let canvas: HTMLElement | undefined;
	let searching = $state(false);
	let writing = $state(false);
	let paletteOpen = $state(false);

	const flowPoint = (clientX: number, clientY: number) => {
		const { x, y } = screenToFlowPosition({ x: clientX, y: clientY });
		return { x: Math.round(x), y: Math.round(y) };
	};

	function centre() {
		const box = canvas?.getBoundingClientRect();
		return box && flowPoint(box.left + box.width / 2, box.top + box.height / 2);
	}

	const slot = (kind: SlotKind) =>
		nextSlot(board.shown, kind, (item) => getInternalNode(item.id)?.measured.height);

	function dragover(event: DragEvent) {
		if (!event.dataTransfer?.types.includes(STAMP_MIME)) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
	}

	function drop(event: DragEvent) {
		const raw = event.dataTransfer?.getData(STAMP_MIME);
		if (!raw) return;
		event.preventDefault();
		try {
			const stamp: unknown = JSON.parse(raw);
			if (isStamp(stamp)) void board.addStamp(stamp, flowPoint(event.clientX, event.clientY));
		} catch {
			/* Not one of our stamps. */
		}
	}
</script>

<div
	{@attach (el) => void (canvas = el)}
	role="presentation"
	class="relative min-w-0 flex-1"
	ondragover={dragover}
	ondrop={drop}
>
	{#key `${board.selected}:${board.viewing?.version}`}
		<Whiteboard
			items={board.shown}
			editable={!board.readOnly}
			onmove={(id, x, y) => board.move(id, x, y)}
			onedit={(id, text) => board.edit(id, text)}
			onremove={(id) => board.remove(id)}
			onresize={(id, width, height) => board.resize(id, width, height)}
			initialViewport={board.storedViewport()}
			onmoveend={(viewport) => board.storeViewport(viewport)}
			onpaneclick={() => {
				searching = false;
				paletteOpen = false;
			}}
		/>
	{/key}
	{#if board.shown.length === 0}
		<div class="pointer-events-none absolute inset-0 grid place-items-center">
			<EmptyState title="Nothing here yet" description="Pin a task or add a note">
				{#snippet icon()}<PinIcon />{/snippet}
			</EmptyState>
		</div>
	{/if}
	{#if searching && !board.readOnly}
		<div
			role="search"
			class="nodrag nowheel nopan absolute top-2 left-1/2 z-20 flex max-h-[calc(100%-4.5rem)] w-96 max-w-[calc(100%-1rem)] -translate-x-1/2 rounded-lg border bg-card p-2 shadow-md lg:max-h-[calc(100%-1.5rem)] lg:max-w-[calc(100%-6rem)]"
		>
			<PinTaskPicker
				onpin={(task) => {
					void board.pin(task, slot('task'));
					searching = false;
				}}
				onclose={() => (searching = false)}
			/>
		</div>
	{/if}
	{#if !board.readOnly}
		<BoardToolbar
			class="absolute inset-x-1 bottom-1 z-10 lg:inset-x-auto lg:top-1/2 lg:right-3 lg:bottom-auto lg:-translate-y-1/2"
			stamps={board.stamps}
			removable={board.removable}
			{searching}
			bind:paletteOpen={
				() => paletteOpen,
				(open) => {
					paletteOpen = open;
					if (open) searching = false;
				}
			}
			onsearch={() => {
				paletteOpen = false;
				searching = !searching;
			}}
			onnote={() => (writing = true)}
			onstamp={(stamp) => board.addStamp(stamp, centre())}
			onsave={(stamp) => board.saveStamp(stamp)}
			onforget={(stamp) => board.forgetStamp(stamp)}
			onzoomin={() => void setZoom(getZoom() * ZOOM_STEP)}
			onzoomout={() => void setZoom(getZoom() / ZOOM_STEP)}
			onfit={() => void fitView({ maxZoom: 1 })}
		/>
	{/if}
</div>

<NoteDialog bind:open={writing} onadd={(text) => board.addNote(text, slot('text'))} />
