<script lang="ts">
	import SearchIcon from '@lucide/svelte/icons/search';
	import StampIcon from '@lucide/svelte/icons/stamp';
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import ScanIcon from '@lucide/svelte/icons/scan';
	import ZoomInIcon from '@lucide/svelte/icons/zoom-in';
	import ZoomOutIcon from '@lucide/svelte/icons/zoom-out';
	import { cn } from '#lib/shared/lib/utils.ts';
	import * as Tooltip from '#lib/shared/ui/primitives/tooltip/index.ts';
	import type { StampSpec } from '../model/nodes.ts';
	import StampPalette from './StampPalette.svelte';
	import ToolbarButton from './ToolbarButton.svelte';

	interface Props {
		stamps: StampSpec[];
		removable: StampSpec[];
		searching: boolean;
		paletteOpen: boolean;
		onsearch: () => void;
		onnote: () => void;
		onstamp: (stamp: StampSpec) => void;
		onsave: (stamp: StampSpec) => void;
		onforget: (stamp: StampSpec) => void;
		onzoomin: () => void;
		onzoomout: () => void;
		onfit: () => void;
		class?: string;
	}

	let {
		stamps,
		removable,
		searching,
		paletteOpen = $bindable(),
		onsearch,
		onnote,
		onstamp,
		onsave,
		onforget,
		onzoomin,
		onzoomout,
		onfit,
		class: className
	}: Props = $props();

	const paletteId = $props.id();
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
			<ToolbarButton label="Add note" icon={StickyNoteIcon} onclick={onnote} />
			<ToolbarButton
				label="Search a task to add"
				icon={SearchIcon}
				aria-expanded={searching}
				onclick={onsearch}
			/>
			<ToolbarButton
				label="Stamp"
				icon={StampIcon}
				aria-expanded={paletteOpen}
				aria-controls={paletteOpen ? paletteId : undefined}
				onclick={() => (paletteOpen = !paletteOpen)}
			/>
			<div class="mx-1 h-px bg-border" aria-hidden="true"></div>
			<ToolbarButton label="Zoom in" icon={ZoomInIcon} onclick={onzoomin} />
			<ToolbarButton label="Zoom out" icon={ZoomOutIcon} onclick={onzoomout} />
			<ToolbarButton label="Center all cards" icon={ScanIcon} onclick={onfit} />
		</div>
	</div>
</Tooltip.Provider>
