<script lang="ts">
	import PanelRightCloseIcon from '@lucide/svelte/icons/panel-right-close';
	import PanelRightOpenIcon from '@lucide/svelte/icons/panel-right-open';
	import PinIcon from '@lucide/svelte/icons/pin';
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import { cn } from '#lib/shared/lib/utils.ts';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.ts';
	import * as Tooltip from '#lib/shared/ui/primitives/tooltip/index.ts';
	import { NEW_NOTE, type StampSpec } from '../model/nodes.ts';
	import PinTaskPicker from './PinTaskPicker.svelte';
	import StampMenu from './StampMenu.svelte';
	import ToolbarButton from './ToolbarButton.svelte';

	interface Props {
		stamps: StampSpec[];
		collapsed: boolean;
		ontoggle: () => void;
		onpin: (task: string) => void;
		onnote: (text: string) => void;
		onstamp: (stamp: StampSpec) => void;
		class?: string;
	}

	let { stamps, collapsed, ontoggle, onpin, onnote, onstamp, class: className }: Props = $props();

	let pinOpen = $state(false);
</script>

<Tooltip.Provider delayDuration={300}>
	<div
		role="toolbar"
		aria-label="Whiteboard tools"
		aria-orientation="vertical"
		class={cn(
			'flex flex-col gap-1 rounded-lg border bg-card p-1 shadow-md transition-opacity motion-reduce:transition-none',
			className
		)}
	>
		{#if !collapsed}
			<ToolbarButton label="Add note" icon={StickyNoteIcon} onclick={() => onnote(NEW_NOTE)} />
			<Popover.Root bind:open={pinOpen}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<ToolbarButton {...props} label="Pin task" icon={PinIcon} />
					{/snippet}
				</Popover.Trigger>
				<Popover.Content side="left" align="center" class="nodrag nowheel nopan w-80">
					<PinTaskPicker
						onpin={(task) => {
							onpin(task);
							pinOpen = false;
						}}
					/>
				</Popover.Content>
			</Popover.Root>
			<StampMenu {stamps} {onstamp} />
			<div class="h-px bg-border"></div>
		{/if}
		<ToolbarButton
			label={collapsed ? 'Show toolbar' : 'Hide toolbar'}
			icon={collapsed ? PanelRightOpenIcon : PanelRightCloseIcon}
			aria-expanded={!collapsed}
			onclick={ontoggle}
		/>
	</div>
</Tooltip.Provider>
