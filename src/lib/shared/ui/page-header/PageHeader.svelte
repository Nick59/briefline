<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/shared/lib/utils.ts';

	interface Props {
		title: string;
		eyebrow?: Snippet;
		titleAddon?: Snippet;
		description?: Snippet;
		actions?: Snippet;
		class?: string;
	}

	let { title, eyebrow, titleAddon, description, actions, class: className }: Props = $props();
</script>

<header class={cn('space-y-1.5', className)}>
	{#if eyebrow}
		<div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
			{@render eyebrow()}
		</div>
	{/if}
	<div class="flex items-start justify-between gap-3 sm:flex-col md:flex-row">
		<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 max-sm:min-h-11">
			<h1 class="min-w-0 font-display text-2xl text-balance wrap-anywhere">{title}</h1>
			{#if titleAddon}{@render titleAddon()}{/if}
		</div>
		{#if actions}
			<div
				class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:shrink-0 max-sm:[&_button]:min-h-11"
			>
				{@render actions()}
			</div>
		{/if}
	</div>
	{#if description}
		<div class="max-w-3xl text-sm text-muted-foreground">{@render description()}</div>
	{/if}
</header>
