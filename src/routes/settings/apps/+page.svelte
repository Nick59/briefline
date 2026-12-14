<script lang="ts">
	import { ConnectedAppsPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Connected apps · Settings · Briefline</title></svelte:head>
<ConnectedAppsPage grants={data.grants} />
