<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import type { ConnectionForm } from '../model/connection-form.svelte.ts';

	interface Props {
		form: ConnectionForm;
		secretsAvailable: boolean;
	}

	let { form, secretsAvailable }: Props = $props();
	const connection = $derived(form.connection);
	const provider = $derived(form.provider);
</script>

{#if provider?.secretLabel}
	<Field
		label={provider.secretLabel}
		for="connection-secret"
		hint="Stored encrypted and never shown again."
	>
		<div class="flex gap-2">
			<Input
				id="connection-secret"
				type="password"
				autocomplete="new-password"
				bind:value={form.secret}
				disabled={!secretsAvailable}
				placeholder={connection?.hasSecret ? 'Saved — leave empty to keep' : ''}
			/>
			{#if connection?.hasSecret}
				<Button
					type="button"
					variant="outline"
					disabled={form.busy}
					onclick={() => form.clearSecret()}>Clear</Button
				>
			{/if}
		</div>
	</Field>
	{#if connection?.secretUnreadable}
		<p class="-mt-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
			The saved API key can't be read, the server secret key (BRIEFLINE_SECRET_KEY) changed or is
			missing. Enter it again and save to replace it.
		</p>
	{/if}
	{#if !secretsAvailable}
		<p class="-mt-2 text-xs text-warning" role="status">
			Saving API keys needs BRIEFLINE_SECRET_KEY on the server (<code class="font-mono"
				>openssl rand -base64 32</code
			>).
		</p>
	{/if}
{/if}
