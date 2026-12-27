<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '#lib/shared/lib/utils.ts';

	interface Props {
		title: string;
		count?: number;
		actions?: Snippet;
		children: Snippet;
		class?: string;
	}

	let { title, count, actions, children, class: className }: Props = $props();
</script>

<section class={cn('space-y-3', className)}>
	<div class="flex min-h-8 flex-wrap items-center justify-between gap-2">
		<h2 class="flex items-center gap-2 text-sm font-medium text-muted-foreground">
			{title}
			{#if count !== undefined}
				<span class="rounded bg-muted px-1.5 font-mono text-[10px] tabular-nums">{count}</span>
			{/if}
		</h2>
		{#if actions}
			<div
				class="ml-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-1 max-sm:[&_button]:min-h-11"
			>
				{@render actions()}
			</div>
		{/if}
	</div>
	{@render children()}
</section>
