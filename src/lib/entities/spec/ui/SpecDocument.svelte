<script lang="ts">
	import { onMount } from 'svelte';
	import PrinterIcon from '@lucide/svelte/icons/printer';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { MarkdownViewer } from '#lib/shared/ui/markdown/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import type { SharedSpec } from '#lib/shared/domain/types.ts';

	/** A text spec as a page to read, print or save as PDF. */
	let { spec }: { spec: SharedSpec } = $props();

	// A document is light, like the paper it is printed on; diagrams follow the page's theme.
	// The saved theme preference is left alone.
	onMount(() => {
		const root = document.documentElement;
		const wasDark = root.classList.contains('dark');
		const keepLight = () => {
			if (!root.classList.contains('dark')) return;
			root.classList.remove('dark');
			root.style.colorScheme = 'light';
		};
		keepLight();
		const observer = new MutationObserver(keepLight);
		observer.observe(root, { attributeFilter: ['class'] });
		return () => {
			observer.disconnect();
			if (wasDark) {
				root.classList.add('dark');
				root.style.colorScheme = 'dark';
			}
		};
	});
	const updated = $derived(
		new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date(spec.updatedAt))
	);
</script>

<div class="spec-doc space-y-6">
	<header class="flex flex-wrap items-start justify-between gap-3">
		<div class="space-y-1">
			<h1 class="text-2xl font-semibold tracking-tight text-balance">{spec.title}</h1>
			<p class="text-sm text-muted-foreground">
				<span class="print:hidden">Updated <RelativeTime value={spec.updatedAt} /></span>
				<!-- "3 minutes ago" means nothing in a saved file. -->
				<span class="hidden print:inline">Updated {updated}</span>
			</p>
		</div>
		<Button variant="outline" size="sm" class="print:hidden" onclick={() => window.print()}>
			<PrinterIcon />Print or save as PDF
		</Button>
	</header>
	{#if spec.kind === 'notes'}
		<pre class="overflow-x-auto text-sm whitespace-pre-wrap">{spec.content}</pre>
	{:else}
		<MarkdownViewer source={spec.content} />
	{/if}
</div>
