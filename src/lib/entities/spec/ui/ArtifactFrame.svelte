<script lang="ts">
	import { onMount } from 'svelte';
	import Maximize2Icon from '@lucide/svelte/icons/maximize-2';
	import { resolve } from '$app/paths';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import type { Spec } from '#lib/shared/domain/types.ts';
	import { ARTIFACT_MESSAGE, artifactSrcdoc } from '../lib/artifact-srcdoc.ts';

	let { spec, fill = false }: { spec: Spec; fill?: boolean } = $props();
	let frame = $state<HTMLIFrameElement>();
	// The artifact starts only once this page can answer it; otherwise its first call is lost.
	let listening = $state(false);

	const OPERATIONS = {
		get: 'get_artifact_doc',
		set: 'set_artifact_doc',
		list: 'list_artifact_docs',
		delete: 'delete_artifact_doc'
	} as const;

	type Call = {
		id: number;
		op: keyof typeof OPERATIONS;
		collection?: unknown;
		doc?: unknown;
		data?: unknown;
	};

	onMount(() => {
		async function onMessage(event: MessageEvent) {
			const message = event.data as Partial<Call> & { [ARTIFACT_MESSAGE]?: string };
			if (event.source !== frame?.contentWindow || message?.[ARTIFACT_MESSAGE] !== 'call') return;
			const { id, op, collection, doc, data } = message as Call;
			const name = OPERATIONS[op];
			const reply = (body: object) =>
				frame?.contentWindow?.postMessage({ [ARTIFACT_MESSAGE]: 'reply', id, ...body }, '*');
			if (!name) return reply({ ok: false, message: `Unknown operation '${String(op)}'` });
			const input = { spec: spec.id, collection, ...(doc === undefined ? {} : { doc }), data };
			const outcome = await runOperation<{ data?: unknown }>(name, input, {
				refresh: false,
				silent: true
			});
			if (outcome.ok) {
				const result = outcome.result;
				reply({ ok: true, result: op === 'get' ? result?.data : result });
			} else if (op === 'get' && /not found/i.test(outcome.message)) {
				reply({ ok: true, result: null });
			} else {
				reply({ ok: false, message: outcome.message });
			}
		}
		window.addEventListener('message', onMessage);
		listening = true;
		return () => window.removeEventListener('message', onMessage);
	});
</script>

{#if !fill}
	<div class="mb-1.5 flex justify-end">
		<a
			href={resolve('/artifacts/[spec]', { spec: spec.id })}
			class="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
		>
			<Maximize2Icon class="size-3.5" />Full screen
		</a>
	</div>
{/if}
<!-- No allow-same-origin: the page runs in an opaque origin and cannot reach Briefline's cookies or API. -->
<iframe
	bind:this={frame}
	title={spec.title}
	sandbox="allow-scripts allow-forms"
	srcdoc={listening ? artifactSrcdoc(spec.content) : undefined}
	class={fill ? 'min-h-0 w-full flex-1 bg-white' : 'h-[70vh] w-full rounded-lg border bg-white'}
></iframe>
