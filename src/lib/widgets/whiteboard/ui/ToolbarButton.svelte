<script lang="ts">
	import type { Component, ComponentProps } from 'svelte';
	import { mergeProps } from 'bits-ui';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import * as Tooltip from '#lib/shared/ui/primitives/tooltip/index.ts';

	interface Props extends ComponentProps<typeof Button> {
		label: string;
		icon: Component;
	}

	let { label, icon: Icon, class: className, ...rest }: Props = $props();
</script>

<Tooltip.Root>
	<Tooltip.Trigger>
		{#snippet child({ props })}
			<Button
				{...mergeProps(rest, props)}
				variant="ghost"
				size="icon-sm"
				aria-label={label}
				data-action-label={label}
				class={cn('nodrag nowheel nopan size-10 lg:pointer-fine:size-7', className)}
			>
				<Icon />
			</Button>
		{/snippet}
	</Tooltip.Trigger>
	<Tooltip.Content side="left">{label}</Tooltip.Content>
</Tooltip.Root>
