<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	interface Props {
		title: string;
		description: string;
		confirmLabel?: string;
		onconfirm: () => Promise<unknown>;
		trigger?: Snippet<[{ props: Record<string, unknown> }]>;
		open?: boolean;
	}

	let {
		title,
		description,
		confirmLabel = 'Delete',
		onconfirm,
		trigger,
		open = $bindable(false)
	}: Props = $props();

	// Closed first: a refusal is reported by a toast, which a modal would cover.
	async function confirm() {
		open = false;
		await onconfirm();
	}
</script>

<Dialog.Root bind:open>
	{#if trigger}
		<Dialog.Trigger>
			{#snippet child({ props })}
				{@render trigger({ props })}
			{/snippet}
		</Dialog.Trigger>
	{/if}
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>{title}</Dialog.Title>
			<Dialog.Description>{description}</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (open = false)}>Cancel</Button>
			<Button variant="destructive" onclick={confirm}>{confirmLabel}</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
