<script lang="ts">
	import type { Snippet } from 'svelte';
	import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import * as Menu from '#lib/shared/ui/primitives/dropdown-menu/index.js';

	interface Props {
		label: string;
		canUp: boolean;
		canDown: boolean;
		onmove: (direction: -1 | 1) => void | Promise<void>;
		more?: Snippet;
	}

	let { label, canUp, canDown, onmove, more }: Props = $props();
</script>

<Menu.Root>
	<Menu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				class="size-10 shrink-0 sm:pointer-fine:size-7"
				aria-label={label}
			>
				<EllipsisIcon />
			</Button>
		{/snippet}
	</Menu.Trigger>
	<Menu.Content align="end" class="w-48 max-w-(--bits-dropdown-menu-content-available-width)">
		<Menu.Item disabled={!canUp} onSelect={() => void onmove(-1)}>
			<ArrowUpIcon />Move up
		</Menu.Item>
		<Menu.Item disabled={!canDown} onSelect={() => void onmove(1)}>
			<ArrowDownIcon />Move down
		</Menu.Item>
		{@render more?.()}
	</Menu.Content>
</Menu.Root>
