<script lang="ts">
	import { InvitePage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Join {data.team.name} · Briefline</title></svelte:head>
<InvitePage {...data} />
