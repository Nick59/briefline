<script lang="ts">
	import PinIcon from '@lucide/svelte/icons/pin';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import type { BoardModel } from '../model/board.svelte.ts';
	import BoardTabs from './BoardTabs.svelte';
	import BoardToolbar from './BoardToolbar.svelte';
	import BoardVersionBar from './BoardVersionBar.svelte';
	import Whiteboard from './Whiteboard.svelte';

	interface Props {
		board: BoardModel;
		teams: { id: string; name: string }[];
		open: boolean;
	}

	let { board, teams, open = $bindable() }: Props = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="flex h-[80vh] flex-col sm:max-w-6xl">
		<Dialog.Header class="flex-row items-center justify-between gap-4 pr-8">
			<Dialog.Title>Whiteboard</Dialog.Title>
			<BoardTabs {teams} value={board.selected} onselect={(id) => board.select(id)} />
		</Dialog.Header>
		<div class="flex flex-wrap items-center justify-between gap-2">
			{#if board.board}
				<BoardVersionBar
					board={board.board}
					shown={board.viewing?.version ?? board.board.current}
					onview={(version) => board.view(version)}
					onclean={() => board.clean()}
				/>
			{/if}
			{#if !board.readOnly}
				<BoardToolbar
					onpin={(task) => board.pin(task)}
					onnote={(text) => board.addNote(text)}
					onbadge={(badge) => board.addBadge(badge)}
				/>
			{/if}
		</div>
		<div class="relative min-h-0 flex-1 overflow-hidden rounded-lg border">
			{#key `${board.selected}:${board.viewing?.version}`}
				<Whiteboard
					items={board.shown}
					editable={!board.readOnly}
					onmove={(id, x, y) => board.move(id, x, y)}
					onedit={(id, text) => board.edit(id, text)}
					onremove={(id) => board.remove(id)}
				/>
			{/key}
			{#if board.shown.length === 0}
				<div class="pointer-events-none absolute inset-0 grid place-items-center">
					<EmptyState title="Nothing here yet" description="Pin a task or add a note">
						{#snippet icon()}<PinIcon />{/snippet}
					</EmptyState>
				</div>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>
