<script lang="ts">
	import { untrack } from 'svelte';
	import MaximizeIcon from '@lucide/svelte/icons/maximize-2';
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import PinIcon from '@lucide/svelte/icons/pin';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import type { BoardItem } from '#lib/shared/domain/types.ts';
	import { BoardModel } from '../model/board.svelte.ts';
	import { NEW_NOTE } from '../model/nodes.ts';
	import BoardTabs from './BoardTabs.svelte';
	import PinTaskPicker from './PinTaskPicker.svelte';
	import Whiteboard from './Whiteboard.svelte';

	interface Props {
		/** The personal board, from the page load. */
		items: BoardItem[];
		teams: { id: string; name: string }[];
	}

	let { items, teams }: Props = $props();

	const board = new BoardModel(untrack(() => items));
	let open = $state(false);
</script>

{#snippet empty()}
	<EmptyState title="Nothing here yet" description="Pin a task or add a note">
		{#snippet icon()}<PinIcon />{/snippet}
	</EmptyState>
{/snippet}

<Section title="Whiteboard">
	{#snippet actions()}
		<BoardTabs {teams} value={board.selected} onselect={(id) => board.select(id)} />
	{/snippet}
	<div class="relative h-72 overflow-hidden rounded-lg border">
		<!-- Svelte Flow fits the view only on mount, so remount to frame new and moved items -->
		{#key board.items}
			<Whiteboard items={board.items} />
		{/key}
		{#if board.items.length === 0}<div class="absolute inset-0 grid place-items-center">
				{@render empty()}
			</div>{/if}
		<button
			type="button"
			class="group absolute inset-0 grid cursor-zoom-in place-items-center transition-colors hover:bg-background/40 focus-visible:bg-background/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none"
			aria-label="Open the whiteboard to edit it"
			onclick={() => (open = true)}
		>
			<span
				class="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-medium text-card-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
			>
				<MaximizeIcon class="size-4" aria-hidden="true" />Expand
			</span>
		</button>
	</div>
</Section>

<Dialog.Root bind:open>
	<Dialog.Content class="flex h-[80vh] flex-col sm:max-w-6xl">
		<Dialog.Header class="flex-row items-center justify-between gap-4 pr-8">
			<Dialog.Title>Whiteboard</Dialog.Title>
			<BoardTabs {teams} value={board.selected} onselect={(id) => board.select(id)} />
		</Dialog.Header>
		<div class="flex items-center justify-end gap-2">
			<PinTaskPicker onpin={(key) => board.pin(key)} />
			<Button variant="outline" onclick={() => board.addNote(NEW_NOTE)}>
				<StickyNoteIcon /> Add note
			</Button>
		</div>
		<div class="relative min-h-0 flex-1 overflow-hidden rounded-lg border">
			{#key board.selected}
				<Whiteboard
					items={board.items}
					editable
					onmove={(id, x, y) => board.move(id, x, y)}
					onedit={(id, text) => board.edit(id, text)}
					onremove={(id) => board.remove(id)}
				/>
			{/key}
			{#if board.items.length === 0}
				<div class="pointer-events-none absolute inset-0 grid place-items-center">
					{@render empty()}
				</div>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
