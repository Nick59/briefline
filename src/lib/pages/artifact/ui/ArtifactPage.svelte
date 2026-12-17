<script lang="ts">
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import { resolve } from '$app/paths';
	import type { Spec } from '#lib/shared/domain/types.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { ArtifactFrame } from '#lib/entities/spec/index.ts';

	interface Props {
		spec: Spec;
	}

	let { spec }: Props = $props();

	function back() {
		if (history.length > 1) history.back();
		else location.assign(resolve('/'));
	}
</script>

<div class="flex h-dvh flex-col bg-background">
	<header class="flex items-center gap-2 border-b px-3 py-2">
		<Button variant="ghost" size="sm" onclick={back}><ArrowLeftIcon />Back</Button>
		<h1 class="min-w-0 truncate text-sm font-medium">{spec.title}</h1>
	</header>
	<ArtifactFrame {spec} fill />
</div>
