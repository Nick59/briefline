<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { postAction } from '../model/post-action.ts';

	let { name: current }: { name: string } = $props();

	let name = $derived(current);
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		await postAction('rename', { name }, 'Team renamed');
		busy = false;
	}
</script>

<form class="flex items-end gap-3" onsubmit={submit}>
	<Field label="Name" for="team-rename" class="flex-1">
		<Input id="team-rename" bind:value={name} required maxlength={60} />
	</Field>
	<Button type="submit" variant="outline" disabled={busy || !name.trim() || name === current}
		>Rename</Button
	>
</form>
