<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import type { TicketingConnection, TicketProviderInfo } from '#lib/shared/domain/types.ts';
	import { ConnectionForm, type ConnectionTeam } from '../model/connection-form.svelte.ts';
	import ConnectionFields from './ConnectionFields.svelte';
	import SecretField from './SecretField.svelte';
	import HeadersEditor from './HeadersEditor.svelte';

	interface Props {
		providers: TicketProviderInfo[];
		/** Edits this connection; creates a new one when omitted. */
		connection?: TicketingConnection;
		secretsAvailable: boolean;
		trigger?: Snippet<[{ props: Record<string, unknown> }]>;
	}

	let { providers, connection, secretsAvailable, trigger }: Props = $props();

	const form = new ConnectionForm(() => ({
		providers,
		connection,
		teams: (page.data.teams ?? []) as ConnectionTeam[]
	}));
</script>

<Dialog.Root bind:open={form.open} onOpenChange={(value) => value && form.reset()}>
	<Dialog.Trigger>
		{#snippet child({ props })}
			{#if trigger}{@render trigger({ props })}{:else if connection}<Button
					{...props}
					variant="outline"
					size="sm"
					aria-label="Edit {connection.name}"><PencilIcon />Edit</Button
				>{:else}<Button {...props}><PlusIcon />New connection</Button>{/if}
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content class="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
		<form class="grid gap-4" onsubmit={(event) => form.submit(event)}>
			<Dialog.Header>
				<Dialog.Title>{connection ? 'Edit connection' : 'New ticketing connection'}</Dialog.Title>
				<Dialog.Description>
					An account in an external system. Projects pick a connection and add their own project,
					team or repository.
				</Dialog.Description>
			</Dialog.Header>

			<ConnectionFields {form} />
			<SecretField {form} {secretsAvailable} />
			<HeadersEditor {form} {secretsAvailable} />

			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (form.open = false)}>Cancel</Button>
				<Button type="submit" disabled={form.busy || !form.name || !form.provider}>
					{connection ? 'Save connection' : 'Create connection'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
