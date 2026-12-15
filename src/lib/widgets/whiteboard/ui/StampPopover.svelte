<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import StampForm from './StampForm.svelte';

	interface Props {
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		initial: StampSpec;
		onsubmit: (stamp: StampSpec) => void;
	}

	let { trigger, initial, onsubmit }: Props = $props();

	let open = $state(false);
</script>

<Popover.Root bind:open>
	<Popover.Trigger>
		{#snippet child({ props })}{@render trigger({ props })}{/snippet}
	</Popover.Trigger>
	<Popover.Content class="nodrag nowheel nopan">
		<StampForm
			{initial}
			onsubmit={(stamp) => {
				onsubmit(stamp);
				open = false;
			}}
		/>
	</Popover.Content>
</Popover.Root>
