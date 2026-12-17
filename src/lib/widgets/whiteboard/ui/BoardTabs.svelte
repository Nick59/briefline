<script lang="ts">
	import * as Tabs from '#lib/shared/ui/primitives/tabs/index.ts';
	import { PERSONAL } from '../model/board.svelte.ts';

	interface Props {
		teams: { id: string; name: string }[];
		value: string;
		onselect: (board: string) => void;
	}

	let { teams, value, onselect }: Props = $props();
</script>

<Tabs.Root {value} onValueChange={onselect} class="max-w-full min-w-0 items-start">
	<Tabs.List
		aria-label="Whiteboards"
		class="max-w-full justify-start overflow-x-auto group-data-horizontal/tabs:h-auto"
	>
		<Tabs.Trigger value={PERSONAL} class="min-h-8 flex-none">Personal</Tabs.Trigger>
		{#each teams as team (team.id)}
			<Tabs.Trigger value={team.id} title={team.name} class="min-h-8 max-w-48 flex-none"
				><span class="truncate">{team.name}</span></Tabs.Trigger
			>
		{/each}
	</Tabs.List>
</Tabs.Root>
