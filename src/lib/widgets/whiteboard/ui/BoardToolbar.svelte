<script lang="ts">
	import SearchIcon from '@lucide/svelte/icons/search';
	import StampIcon from '@lucide/svelte/icons/stamp';
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import { cn } from '#lib/shared/lib/utils.ts';
	import * as Tooltip from '#lib/shared/ui/primitives/tooltip/index.ts';
	import { NEW_NOTE, type StampSpec } from '../model/nodes.ts';
	import StampPalette from './StampPalette.svelte';
	import ToolbarButton from './ToolbarButton.svelte';

	interface Props {
		stamps: StampSpec[];
		removable: StampSpec[];
		searching: boolean;
		onsearch: () => void;
		onnote: (text: string) => void;
		onstamp: (stamp: StampSpec) => void;
		onsave: (stamp: StampSpec) => void;
		onforget: (stamp: StampSpec) => void;
		class?: string;
	}

	let {
		stamps,
		removable,
		searching,
		onsearch,
		onnote,
		onstamp,
		onsave,
		onforget,
		class: className
	}: Props = $props();

	const paletteId = $props.id();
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
		</div>
	</div>
</Tooltip.Provider>
