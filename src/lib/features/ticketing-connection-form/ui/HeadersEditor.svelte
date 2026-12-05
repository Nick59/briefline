<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import type { ConnectionForm } from '../model/connection-form.svelte.ts';

	interface Props {
		form: ConnectionForm;
		secretsAvailable: boolean;
	}

	let { form, secretsAvailable }: Props = $props();
</script>

<details
	class="rounded-md border px-3 py-2"
	open={form.headers.length > 0 || Boolean(form.connection?.headersUnreadable)}
>
	<summary class="cursor-pointer text-sm font-medium">Custom headers</summary>
	<div class="mt-3 grid gap-3">
		{#if form.connection?.headersUnreadable}
			<p class="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
				Saved headers can't be read, the server secret key (BRIEFLINE_SECRET_KEY) changed or is
				missing. Enter them again and save to replace them.
			</p>
		{/if}
		<p class="text-sm text-muted-foreground">
			Sent with every request to this provider, e.g. Cloudflare Access service token headers.
		</p>
		{#each form.headers as header, index (index)}
			<div class="flex items-center gap-2">
				<Input
					bind:value={header.name}
					aria-label="Header {index + 1} name"
					placeholder="CF-Access-Client-Id"
					maxlength={200}
					autocomplete="off"
				/>
				<Input
					type="password"
					bind:value={header.value}
					aria-label="Header {index + 1} value"
					autocomplete="new-password"
					disabled={!secretsAvailable}
					placeholder={header.saved ? '•••••• (unchanged)' : 'Value'}
				/>
				<Button
					type="button"
					variant="outline"
					size="icon"
					aria-label="Remove header {header.name || index + 1}"
					onclick={() => form.removeHeader(index)}><TrashIcon /></Button
				>
			</div>
		{/each}
		<div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				disabled={!secretsAvailable || form.headers.length >= 20}
				onclick={() => form.addHeader()}><PlusIcon />Add header</Button
			>
		</div>
		{#if !secretsAvailable}
			<p class="text-xs text-warning" role="status">
				Saving headers needs BRIEFLINE_SECRET_KEY on the server.
			</p>
		{/if}
	</div>
</details>
