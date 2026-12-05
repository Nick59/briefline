<script lang="ts">
	import { WelcomePage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Welcome · Briefline</title></svelte:head>
<WelcomePage next={data.next} name={data.name} {form} />
