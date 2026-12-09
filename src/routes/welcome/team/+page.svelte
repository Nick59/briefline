<script lang="ts">
	import { WelcomeTeamPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Create your team · Briefline</title></svelte:head>
<WelcomeTeamPage next={data.next} {form} />
