<script lang="ts">
	import type { Viewport } from '@xyflow/svelte';
	import { untrack } from 'svelte';
	import MaximizeIcon from '@lucide/svelte/icons/maximize-2';
	import PinIcon from '@lucide/svelte/icons/pin';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import type { Board } from '#lib/shared/domain/types.ts';
	import { BoardModel } from '../model/board.svelte.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import BoardTabs from './BoardTabs.svelte';
	import BoardDialog from './BoardDialog.svelte';
	import Whiteboard from './Whiteboard.svelte';

	interface Props {
		/** The personal board, from the page load. */
		board: Board;
		/** The viewer's saved stamps. */
		stamps: StampSpec[];
		/** The viewer's remembered view of each board. */
		views: Record<string, Viewport>;
		teams: { id: string; name: string }[];
	}

	let { board: initial, stamps, views, teams }: Props = $props();

	const board = new BoardModel(
		untrack(() => initial),
		untrack(() => stamps),
		untrack(() => views)
	);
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

<BoardDialog {board} {teams} bind:open />
