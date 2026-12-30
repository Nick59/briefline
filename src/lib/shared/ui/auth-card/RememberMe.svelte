<script lang="ts">
	import { Label } from '#lib/shared/ui/primitives/label/index.js';

	interface Props {
		checked: boolean;
	}

	let { checked = $bindable() }: Props = $props();
</script>

<Label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-normal">
	<input name="rememberMe" type="checkbox" bind:checked class="size-4 accent-primary" />
	Remember me for 30 days
</Label>
