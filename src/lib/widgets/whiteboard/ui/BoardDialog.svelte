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
		class="flex h-dvh max-h-none w-screen max-w-none flex-col rounded-none ring-0 sm:max-w-none"
		showCloseButton={false}
	>
		<Dialog.Header class="flex-row items-center gap-4">
			<Dialog.Title>Whiteboard</Dialog.Title>
			<div class="ml-auto flex items-center gap-2">
				<BoardTabs {teams} value={board.selected} onselect={(id) => board.select(id)} />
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
