<script lang="ts">
	import { Label } from '#lib/shared/ui/primitives/label/index.js';
	import { Switch } from '#lib/shared/ui/primitives/switch/index.js';

	interface Props {
		checked: boolean;
	}

	let { checked = $bindable() }: Props = $props();
	const id = $props.id();
</script>

<Label
	for={id}
	class="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border bg-muted/40 px-3 text-sm font-normal hover:bg-muted"
>
	Remember me for 30 days
	<Switch {id} name="rememberMe" value="on" bind:checked class="cursor-pointer" />
</Label>
