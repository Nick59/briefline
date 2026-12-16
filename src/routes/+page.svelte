<script lang="ts">
	import { HomePage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Projects · Briefline</title></svelte:head>
<HomePage
	projects={data.projects}
	activity={data.activity}
	board={data.board}
	stamps={data.stamps}
	views={data.views}
	teams={data.teams}
/>
