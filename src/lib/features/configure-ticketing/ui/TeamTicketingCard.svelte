<script lang="ts">
	import * as Card from '#lib/shared/ui/primitives/card/index.js';
	import type {
		TeamTicketing,
		TicketingConnection,
		TicketProviderInfo
	} from '#lib/shared/domain/types.ts';
	import TicketingForm from './TicketingForm.svelte';

	interface Props {
		teamId: string;
		title?: string;
		/** Only the owner of the team changes it; everyone else reads a summary. */
		owner: boolean;
		ticketing: TeamTicketing;
		providers: TicketProviderInfo[];
		connections: TicketingConnection[];
	}

	let { teamId, title = 'Ticketing', owner, ticketing, providers, connections }: Props = $props();

	const teamConnections = $derived(connections.filter((c) => c.teamId === teamId));
	const connection = $derived(teamConnections.find((c) => c.id === ticketing.connectionId));
	const summary = $derived.by(() => {
		if (!connection) return 'Not connected';
		const provider =
			providers.find((p) => p.id === connection.provider)?.label ?? connection.provider;
		const target = Object.values(ticketing.target).join(', ');
		return [connection.name, provider, target].filter(Boolean).join(' · ');
	});
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{title}</Card.Title>
		<Card.Description>
			Every project of this team syncs its tickets with one external project.
		</Card.Description>
	</Card.Header>
	<Card.Content>
		{#if owner}
			<TicketingForm {teamId} {ticketing} {providers} connections={teamConnections} />
		{:else}
			<p class="text-sm text-muted-foreground">{summary}</p>
		{/if}
	</Card.Content>
</Card.Root>
