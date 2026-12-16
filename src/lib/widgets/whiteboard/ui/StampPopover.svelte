<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.ts';
	import type { StampSize } from '#lib/shared/domain/constants.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import StampForm from './StampForm.svelte';
	import StampSizePicker from './StampSizePicker.svelte';

	interface Props {
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		initial: StampSpec;
		size: StampSize;
		onsubmit: (stamp: StampSpec) => void;
		onsize: (size: StampSize) => void;
	}

	let { trigger, initial, size, onsubmit, onsize }: Props = $props();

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
		<StampSizePicker value={size} onchange={onsize} />
	</Popover.Content>
</Popover.Root>
