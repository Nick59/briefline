<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { openQuickJump } from '../model/state.svelte.ts';

	let { onclick }: { onclick?: () => void } = $props();

	const isMac = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.userAgent);
</script>

<Button
	variant="outline"
	type="button"
	onclick={() => {
		onclick?.();
		openQuickJump();
	}}
	aria-keyshortcuts="Control+K Meta+K"
	class="w-full gap-2 bg-background/60 px-2 font-normal text-muted-foreground hover:bg-sidebar-accent max-lg:h-10"
>
	<SearchIcon class="size-4" />
	<span class="flex-1 text-left">Jump to ticket</span>
	<kbd class="hidden rounded border bg-muted px-1.5 font-mono text-[10px] pointer-fine:block"
		>{isMac ? '⌘K' : 'Ctrl K'}</kbd
	>
</Button>
