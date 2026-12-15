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

<Tabs.Root {value} onValueChange={onselect}>
	<Tabs.List aria-label="Whiteboards">
		<Tabs.Trigger value={PERSONAL}>Personal</Tabs.Trigger>
		{#each teams as team (team.id)}
			<Tabs.Trigger value={team.id}>{team.name}</Tabs.Trigger>
		{/each}
	</Tabs.List>
</Tabs.Root>
