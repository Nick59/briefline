<script lang="ts">
	import { SpecDocument } from '#lib/entities/spec/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- Browsers suggest the page title as the PDF's file name. -->
<svelte:head><title>{data.spec.title}</title></svelte:head>

<main class="mx-auto max-w-3xl px-5 py-10 print:max-w-none print:p-0">
	<SpecDocument spec={data.spec} />
</main>
