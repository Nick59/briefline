<script lang="ts">
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ArtifactFrame } from '#lib/entities/spec/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function back() {
		if (history.length > 1) history.back();
		else location.assign('/');
	}
</script>

<svelte:head><title>{data.spec.title} · Briefline</title></svelte:head>
<div class="flex h-dvh flex-col bg-background">
	<header class="flex items-center gap-2 border-b px-3 py-2">
		<Button variant="ghost" size="sm" onclick={back}><ArrowLeftIcon />Back</Button>
		<h1 class="min-w-0 truncate text-sm font-medium">{data.spec.title}</h1>
	</header>
	<ArtifactFrame spec={data.spec} fill />
</div>
