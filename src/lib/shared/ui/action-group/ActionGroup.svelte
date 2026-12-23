<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import { IsMobile } from '#lib/shared/lib/hooks/is-mobile.svelte.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.js';

	interface Props {
		label: string;
		class?: string;
		triggerText?: string;
		iconOnly?: boolean;
		children: Snippet;
	}

	let {
		label,
		class: className,
		triggerText = 'Actions',
		iconOnly = false,
		children
	}: Props = $props();
	const phone = new IsMobile(640);
	let open = $state(false);
	let opensDialog = false;
	let controls: HTMLDivElement;

	// Keep child dialogs and unsaved form state alive when the phone rotates.
	// Only the controls move into the floating panel while it is open.
	function showControls(panel: HTMLDivElement) {
		const node = controls;
		const home = node.parentElement!;
		panel.append(node);
		return () => {
			home.append(node);
		};
	}

	function activate(event: MouseEvent) {
		const action = event.target instanceof Element ? event.target.closest('button, a[href]') : null;
		if (!action || action.matches(':disabled, [aria-disabled="true"], [aria-haspopup="menu"]'))
			return;
		opensDialog = action.getAttribute('aria-haspopup') === 'dialog';
		open = false;
	}

	function restoreFocus(event: Event) {
		if (opensDialog) event.preventDefault();
		opensDialog = false;
	}
</script>

{#if phone.current}
	<Popover.Root bind:open>
		<Popover.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant={iconOnly ? 'ghost' : 'outline'}
					size={iconOnly ? 'icon-sm' : 'sm'}
					class={cn('ml-auto min-h-11', iconOnly ? 'min-w-11' : 'bg-card')}
					aria-label={label}
				>
					{#if iconOnly}<EllipsisIcon />{:else}{triggerText}<ChevronDownIcon />{/if}
				</Button>
			{/snippet}
		</Popover.Trigger>
		<Popover.Content
			align="end"
			collisionPadding={8}
			aria-label={label}
			class="max-h-(--bits-popover-content-available-height) w-56 max-w-(--bits-popover-content-available-width) overflow-y-auto p-1.5"
			onclick={activate}
			onCloseAutoFocus={restoreFocus}
		>
			<div {@attach showControls}></div>
		</Popover.Content>
	</Popover.Root>
{/if}

<div class="max-sm:hidden sm:contents">
	<div
		bind:this={controls}
		class={phone.current
			? cn(
					'flex flex-col gap-1 [&_[data-action-label]]:after:content-[attr(data-action-label)]',
					'[&_:is(button,a[href])]:h-auto [&_:is(button,a[href])]:min-h-11 [&_:is(button,a[href])]:w-full [&_:is(button,a[href])]:justify-start [&_:is(button,a[href])]:gap-2 [&_:is(button,a[href])]:px-2.5',
					'[&_:is(button,a[href])]:text-left [&_:is(button,a[href])]:wrap-anywhere [&_:is(button,a[href])]:whitespace-normal',
					'[&_:is(button,a[href])]:border-transparent [&_:is(button,a[href])]:bg-transparent [&_:is(button,a[href])]:text-popover-foreground [&_:is(button,a[href]):hover]:bg-accent [&_:is(button,a[href]):hover]:text-accent-foreground'
				)
			: cn('flex flex-wrap items-center gap-2', className)}
	>
		{@render children()}
	</div>
</div>
