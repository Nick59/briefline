<script lang="ts">
	import { ArtifactPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.spec.title} · Briefline</title></svelte:head>
<ArtifactPage spec={data.spec} />
