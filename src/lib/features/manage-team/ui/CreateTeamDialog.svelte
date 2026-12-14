<script lang="ts">
	import type { Snippet } from 'svelte';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { postAction } from '../model/post-action.ts';

	let { trigger }: { trigger?: Snippet<[{ props: Record<string, unknown> }]> } = $props();
	let open = $state(false);
	let name = $state('');
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await postAction('/teams?/create', { name }, 'Team created');
		busy = false;
		if (outcome.ok) open = false;
	}
</script>

<Dialog.Root bind:open onOpenChange={(value) => value && (name = '')}>
	<Dialog.Trigger>
		{#snippet child({ props })}
			{#if trigger}
				{@render trigger({ props })}
			{:else}
				<Button {...props}><PlusIcon />New team</Button>
			{/if}
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content class="sm:max-w-md">
		<form class="grid gap-4" onsubmit={submit}>
			<Dialog.Header>
				<Dialog.Title>New team</Dialog.Title>
				<Dialog.Description
					>A team shares its projects with the people you invite. You become its owner.</Dialog.Description
				>
			</Dialog.Header>
			<Field label="Name" for="team-name">
				<Input id="team-name" bind:value={name} required maxlength={60} placeholder="Acme" />
			</Field>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={busy || !name.trim()}>Create team</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
