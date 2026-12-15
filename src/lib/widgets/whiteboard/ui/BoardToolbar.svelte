<script lang="ts">
	import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';
	import { boardBadgeTone, toneClasses } from '#lib/shared/config/tokens/index.ts';
	import {
		BOARD_BADGES,
		BOARD_BADGE_LABELS,
		type BoardBadge
	} from '#lib/shared/domain/constants.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { NEW_NOTE } from '../model/nodes.ts';
	import PinTaskPicker from './PinTaskPicker.svelte';

	interface Props {
		onpin: (task: string) => void;
		onnote: (text: string) => void;
		onbadge: (badge: BoardBadge) => void;
	}

	let { onpin, onnote, onbadge }: Props = $props();
</script>

<div class="flex flex-wrap items-center justify-end gap-2">
	{#each BOARD_BADGES as badge (badge)}
		<Button variant="outline" size="sm" onclick={() => onbadge(badge)}>
			<span class="size-2 rounded-full {toneClasses[boardBadgeTone[badge]].dot}" aria-hidden="true"
			></span>
			{BOARD_BADGE_LABELS[badge]}
		</Button>
	{/each}
	<PinTaskPicker {onpin} />
	<Button variant="outline" onclick={() => onnote(NEW_NOTE)}>
		<StickyNoteIcon /> Add note
	</Button>
</div>
