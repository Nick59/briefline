<script lang="ts">
	import SearchIcon from '@lucide/svelte/icons/search';
	import StampIcon from '@lucide/svelte/icons/stamp';
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import { cn } from '#lib/shared/lib/utils.ts';
	import * as Popover from '#lib/shared/ui/primitives/popover/index.ts';
	import * as Tooltip from '#lib/shared/ui/primitives/tooltip/index.ts';
	import { NEW_NOTE, type StampSpec } from '../model/nodes.ts';
	import PinTaskPicker from './PinTaskPicker.svelte';
	import StampPalette from './StampPalette.svelte';
	import ToolbarButton from './ToolbarButton.svelte';

	interface Props {
		stamps: StampSpec[];
		removable: StampSpec[];
		onpin: (task: string) => void;
		onnote: (text: string) => void;
		onstamp: (stamp: StampSpec) => void;
		onsave: (stamp: StampSpec) => void;
		onforget: (stamp: StampSpec) => void;
		class?: string;
	}

	let {
		stamps,
		removable,
		onpin,
		onnote,
		onstamp,
		onsave,
		onforget,
		class: className
	}: Props = $props();

	const paletteId = $props.id();
	let pinOpen = $state(false);
	let paletteOpen = $state(false);
</script>

<Tooltip.Provider delayDuration={300}>
	<div class={cn('flex items-start gap-2', className)}>
		{#if paletteOpen}
			<StampPalette id={paletteId} {stamps} {removable} onplace={onstamp} {onsave} {onforget} />
		{/if}
		<div
			role="group"
			aria-label="Whiteboard tools"
			class="flex flex-col gap-1 rounded-lg border bg-card p-1 shadow-md"
		>
			<ToolbarButton label="Add note" icon={StickyNoteIcon} onclick={() => onnote(NEW_NOTE)} />
			<Popover.Root bind:open={pinOpen}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<ToolbarButton {...props} label="Search a task to add" icon={SearchIcon} />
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
			<ToolbarButton
				label="Stamp"
				icon={StampIcon}
				aria-expanded={paletteOpen}
				aria-controls={paletteOpen ? paletteId : undefined}
				onclick={() => (paletteOpen = !paletteOpen)}
			/>
		</div>
	</div>
</Tooltip.Provider>
