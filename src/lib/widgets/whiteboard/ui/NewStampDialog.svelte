<script lang="ts">
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import StampForm from './StampForm.svelte';

	interface Props {
		open: boolean;
		onsave: (stamp: StampSpec) => void;
	}

	let { open = $bindable(), onsave }: Props = $props();
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>New stamp</Dialog.Title>
		</Dialog.Header>
		<StampForm
			onsubmit={(stamp) => {
				onsave(stamp);
				open = false;
			}}
			oncancel={() => (open = false)}
		/>
	</Dialog.Content>
</Dialog.Root>
