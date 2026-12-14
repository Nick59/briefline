<script lang="ts">
	import { TeamSettingsPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.team.name} · Teams · Briefline</title></svelte:head>
<TeamSettingsPage {...data} />
