<script lang="ts">
	import { TeamsPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Teams · Settings · Briefline</title></svelte:head>
<TeamsPage teams={data.teams} />
