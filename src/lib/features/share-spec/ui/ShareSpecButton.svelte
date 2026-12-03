<script lang="ts">
	import Share2Icon from '@lucide/svelte/icons/share-2';
	import { toast } from 'svelte-sonner';
	import { page } from '$app/state';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Switch } from '#lib/shared/ui/primitives/switch/index.js';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';

	let { specId, title }: { specId: string; title: string } = $props();

	let open = $state(false);
	let token = $state<string | null>(null);
	let loaded = $state(false);
	let busy = $state(false);
	const url = $derived(token ? `${page.url.origin}/share/spec/${token}` : null);

	async function run(operation: string, input: Record<string, unknown>) {
		busy = true;
		const outcome = await runOperation<{ token: string | null }>(operation, input, {
			refresh: false
		});
		if (outcome.ok) {
			token = outcome.result.token;
			loaded = true;
		}
		busy = false;
	}

	function onOpenChange(next: boolean) {
		open = next;
		if (!next) return;
		loaded = false;
		void run('get_spec_share', { spec: specId });
	}

	const share = (enabled: boolean, rotate = false) =>
		run('share_spec', { spec: specId, enabled, rotate });

	async function copy() {
		try {
			await navigator.clipboard.writeText(url!);
			toast.success('Link copied');
		} catch {
			toast.error('Copy is blocked by the browser. Select the link and copy it.');
		}
	}
</script>

<Dialog.Root bind:open={() => open, onOpenChange}>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon-sm" aria-label="Share spec"
				><Share2Icon /></Button
			>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title>Share “{title}”</Dialog.Title>
			<Dialog.Description>
				Anyone with the link who can reach this server can read this spec, including later changes.
				They cannot edit it.
			</Dialog.Description>
		</Dialog.Header>
		<label class="flex items-center justify-between gap-3 text-sm">
			Public link
			<Switch checked={!!token} disabled={!loaded || busy} onCheckedChange={(on) => share(on)} />
		</label>
		{#if url}
			<Input
				readonly
				value={url}
				aria-label="Public link"
				onfocus={(e) => e.currentTarget.select()}
			/>
			<div class="flex gap-2">
				<Button size="sm" onclick={copy}>Copy link</Button>
				<Button size="sm" variant="outline" disabled={busy} onclick={() => share(true, true)}>
					Replace link
				</Button>
			</div>
			{#if page.url.hostname === 'localhost'}
				<p class="text-xs text-muted-foreground">
					This is a localhost link: it only opens on this computer.
				</p>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
