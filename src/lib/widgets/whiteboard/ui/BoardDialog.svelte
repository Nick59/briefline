<script lang="ts">
	import { SvelteFlowProvider } from '@xyflow/svelte';
	import XIcon from '@lucide/svelte/icons/x';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.ts';
	import type { BoardModel } from '../model/board.svelte.ts';
	import BoardTabs from './BoardTabs.svelte';
	import BoardStage from './BoardStage.svelte';
	import BoardVersionBar from './BoardVersionBar.svelte';

	interface Props {
		board: BoardModel;
		teams: { id: string; name: string }[];
		open: boolean;
	}

	let { board, teams, open = $bindable() }: Props = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		class="flex h-dvh max-h-none w-full max-w-none flex-col gap-2 overflow-hidden rounded-none p-2 ring-0 sm:max-w-none sm:gap-4 sm:p-4"
		showCloseButton={false}
	>
		<Dialog.Header
			class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4"
		>
			<Dialog.Title>Whiteboard</Dialog.Title>
			<div class="col-span-2 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
				<BoardTabs {teams} value={board.selected} onselect={(id) => board.select(id)} />
			</div>
			<div class="col-start-2 row-start-1 sm:col-start-3">
				<Dialog.Close>
					{#snippet child({ props })}
						<Button variant="ghost" size="icon-lg" aria-label="Close the whiteboard" {...props}>
							<XIcon class="size-6" />
						</Button>
					{/snippet}
				</Dialog.Close>
			</div>
		</Dialog.Header>
		{#if board.board}
			<BoardVersionBar
				board={board.board}
				shown={board.viewing?.version ?? board.board.current}
				onview={(version) => board.view(version)}
				onclean={() => board.clean()}
			/>
		{/if}
		<div class="flex min-h-0 flex-1 overflow-hidden rounded-lg border">
			<SvelteFlowProvider>
				<BoardStage {board} />
			</SvelteFlowProvider>
		</div>
	</Dialog.Content>
</Dialog.Root>
