<script lang="ts">
	import { IsMobile } from '#lib/shared/lib/hooks/is-mobile.svelte.ts';
	import { ActionGroup } from '#lib/shared/ui/action-group/index.ts';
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

	const phone = new IsMobile(640);
	const paletteId = $props.id();
</script>

<Tooltip.Provider delayDuration={300} disabled={phone.current}>
	<div class={cn('flex flex-col items-center gap-2 lg:flex-row lg:items-start', className)}>
		{#if paletteOpen}
			<StampPalette
				class="max-h-[35dvh] lg:max-h-[60dvh]"
				id={paletteId}
				{stamps}
				{removable}
				onplace={onstamp}
				{onsave}
				{onforget}
			/>
		{/if}
		<ActionGroup
			label="Whiteboard tools"
			triggerText="Tools"
			class="flex max-w-full flex-wrap justify-center gap-0.5 rounded-lg border bg-card p-1 shadow-md lg:flex-col lg:flex-nowrap lg:gap-1"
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
			<div
				class="my-1 hidden w-px bg-border sm:block lg:mx-1 lg:my-0 lg:h-px lg:w-auto"
				aria-hidden="true"
			></div>
			<ToolbarButton label="Zoom in" icon={ZoomInIcon} onclick={onzoomin} />
			<ToolbarButton label="Zoom out" icon={ZoomOutIcon} onclick={onzoomout} />
			<ToolbarButton label="Center all cards" icon={ScanIcon} onclick={onfit} />
		</ActionGroup>
	</div>
</Tooltip.Provider>
