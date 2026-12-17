<script lang="ts">
	import { onMount } from 'svelte';
	import Maximize2Icon from '@lucide/svelte/icons/maximize-2';
	import { resolve } from '$app/paths';
	import { cn } from '#lib/shared/lib/utils.ts';
	import type { Spec } from '#lib/shared/domain/types.ts';
	import { artifactSrcdoc } from '../lib/artifact-srcdoc.ts';
	import { attachArtifactBridge } from '../model/artifact-bridge.ts';

	interface Props {
		spec: Spec;
		fill?: boolean;
	}

	let { spec, fill = false }: Props = $props();
	let frame = $state<HTMLIFrameElement>();
	// The artifact starts only once this page can answer it; otherwise its first call is lost.
	let listening = $state(false);

	onMount(() => {
		const detach = attachArtifactBridge(
			() => spec.id,
			() => frame?.contentWindow
		);
		listening = true;
		return detach;
	});
</script>

{#if !fill}
	<div class="mb-1.5 flex justify-end">
		<a
			href={resolve('/artifacts/[spec]', { spec: spec.id })}
			class="flex min-h-8 items-center gap-1 text-xs text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
		>
			<Maximize2Icon class="size-3.5" aria-hidden="true" />Full screen
		</a>
	</div>
{/if}
<!-- No allow-same-origin: the page runs in an opaque origin and cannot reach Briefline's cookies or API. -->
<iframe
	bind:this={frame}
	title={spec.title}
	sandbox="allow-scripts allow-forms"
	srcdoc={listening ? artifactSrcdoc(spec.content) : undefined}
	class={cn('w-full bg-white', fill ? 'min-h-0 flex-1' : 'h-[70dvh] rounded-lg border')}
></iframe>
