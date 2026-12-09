<script lang="ts">
	import { TicketingPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Ticketing · Settings · Briefline</title></svelte:head>
<TicketingPage
	personalTeamId={data.personalTeamId}
	ticketing={data.ticketing}
	connections={data.connections}
	providers={data.providers}
	secretsAvailable={data.secretsAvailable}
/>
