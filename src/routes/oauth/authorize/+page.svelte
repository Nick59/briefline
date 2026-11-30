<script lang="ts">
	import { OAuthConsentPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Connect an application · Briefline</title></svelte:head>
<OAuthConsentPage {data} {form} />
