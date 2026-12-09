<script lang="ts">
	import CableIcon from '@lucide/svelte/icons/cable';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import type {
		TeamTicketing,
		TicketingConnection,
		TicketProviderInfo
	} from '#lib/shared/domain/types.ts';
	import { TicketingFormModel } from '../model/ticketing-form.svelte.ts';
	import StatusMappingEditor from './StatusMappingEditor.svelte';
	import ConnectionPicker from './ConnectionPicker.svelte';
	import TargetPicker from './TargetPicker.svelte';
	import SyncOptions from './SyncOptions.svelte';

	interface Props {
		teamId: string;
		ticketing: TeamTicketing;
		providers: TicketProviderInfo[];
		connections: TicketingConnection[];
	}

	let { teamId, ticketing, providers, connections }: Props = $props();

	const model = new TicketingFormModel(() => ({ teamId, ticketing, providers, connections }));

	$effect.pre(() => model.sync());

	$effect(() => {
		void model.connectionId;
		untrack(() => {
			void model.loadProjects();
			void model.loadStates();
		});
	});
</script>

{#if connections.length === 0}
	<EmptyState
		title="No ticketing connection yet"
		description="Connections hold the account and API key of an external system. Create one, then select it here."
	>
		{#snippet icon()}<CableIcon />{/snippet}
		{#snippet action()}
			<Button href={resolve('/settings/ticketing')} variant="outline">Open Ticketing</Button>
		{/snippet}
	</EmptyState>
{:else}
	<form class="grid gap-5" onsubmit={(event) => model.submit(event)}>
		<ConnectionPicker {model} />

		{#if model.provider}
			<p class="text-sm text-muted-foreground">{model.provider.description}</p>
			<TargetPicker {model} />

			{#if model.provider.supportsStates}
				<StatusMappingEditor
					bind:selection={model.selection}
					saved={ticketing.statusMapping}
					states={model.states}
					loading={model.loadingStates}
					error={model.statesError}
					onreload={() => model.loadStates()}
					onsuggest={() => model.suggest()}
				/>
			{/if}

			<SyncOptions {model} />
		{/if}

		<div><Button type="submit" disabled={model.busy}>Save ticketing</Button></div>
	</form>
{/if}
