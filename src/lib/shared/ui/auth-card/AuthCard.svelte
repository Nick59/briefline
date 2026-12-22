<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/shared/lib/utils.js';
	import Brand from '#lib/shared/ui/brand/Brand.svelte';

	interface Props {
		title: string;
		description?: string;
		children: Snippet;
		footer?: Snippet;
		class?: string;
	}

	let { title, description, children, footer, class: className }: Props = $props();
</script>

<div class="grid min-h-dvh grid-cols-1 place-items-center p-4">
	<div
		class={cn(
			'grid w-full max-w-sm grid-cols-1 gap-4 rounded-xl border bg-card p-6 wrap-anywhere',
			className
		)}
	>
		<div class="space-y-1">
			<div class="mb-5"><Brand /></div>
			<h1 class="text-lg font-semibold">{title}</h1>
			{#if description}<p class="text-sm text-muted-foreground">{description}</p>{/if}
		</div>
		{@render children()}
		{#if footer}<div class="text-sm text-muted-foreground">{@render footer()}</div>{/if}
	</div>
</div>
