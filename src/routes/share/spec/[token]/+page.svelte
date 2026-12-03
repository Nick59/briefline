<script lang="ts">
	import { onMount } from 'svelte';
	import { SpecDocument } from '#lib/entities/spec/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { ARTIFACT_MESSAGE, artifactSrcdoc } from '#lib/entities/spec/lib/artifact-srcdoc.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const spec = $derived(data.spec);
	let frame = $state<HTMLIFrameElement>();
	// The artifact starts only once this page can answer it; otherwise its first call is lost.
	let listening = $state(false);

	// A visitor gets no access to the artifact's stored data; answering stops the page waiting for it.
	onMount(() => {
		function refuse(event: MessageEvent) {
			if (event.source !== frame?.contentWindow || event.data?.[ARTIFACT_MESSAGE] !== 'call')
				return;
			frame?.contentWindow?.postMessage(
				{
					[ARTIFACT_MESSAGE]: 'reply',
					id: event.data.id,
					ok: false,
					message: 'Saved data is not available on a shared page'
				},
				'*'
			);
		}
		window.addEventListener('message', refuse);
		listening = true;
		return () => window.removeEventListener('message', refuse);
	});
</script>

<svelte:head>
	<title>{spec.title}</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<main
	class="mx-auto space-y-6 px-5 py-10 print:max-w-none print:p-0 {spec.kind === 'artifact'
		? 'max-w-5xl'
		: 'max-w-3xl'}"
>
	{#if spec.kind === 'artifact'}
		<header class="space-y-1">
			<h1 class="text-2xl font-semibold tracking-tight text-balance">{spec.title}</h1>
			<p class="text-sm text-muted-foreground">Updated <RelativeTime value={spec.updatedAt} /></p>
		</header>
		<!-- No allow-same-origin: the page cannot reach Briefline's cookies or API. -->
		<iframe
			bind:this={frame}
			title={spec.title}
			sandbox="allow-scripts allow-forms"
			srcdoc={listening ? artifactSrcdoc(spec.content) : undefined}
			class="h-[80vh] w-full rounded-lg border bg-white"
		></iframe>
	{:else}
		<SpecDocument {spec} />
	{/if}
</main>
