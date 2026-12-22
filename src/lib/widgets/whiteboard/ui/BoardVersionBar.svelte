<script lang="ts">
	import BrushCleaningIcon from '@lucide/svelte/icons/brush-cleaning';
	import type { Board } from '#lib/shared/domain/types.ts';
	import { formatDate } from '#lib/shared/lib/format.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';

	interface Props {
		board: Board;
		/** The version on screen, which differs from the current one while reading an old one. */
		shown: number;
		onview: (version: number) => void;
		onclean: () => Promise<unknown>;
	}

	let { board, shown, onview, onclean }: Props = $props();

	const options = $derived(
		[...board.versions].reverse().map((v) => ({
			value: String(v.number),
			label:
				v.number === board.current
					? `Version ${v.number} (current)`
					: `Version ${v.number}${v.createdAt ? ` · ${formatDate(v.createdAt, true)}` : ''}`
		}))
	);
</script>

<div class="flex min-w-0 flex-wrap items-center gap-2">
	<ChoiceSelect
		class="w-auto max-w-full min-w-0 flex-1 sm:w-48 sm:flex-none"
		{options}
		value={String(shown)}
		onchange={(v) => onview(Number(v))}
	/>
	<ConfirmAction
		title="Clean board"
		description="Start an empty board? The current one is kept as version {board.current} and stays viewable."
		confirmLabel="Clean board"
		onconfirm={onclean}
	>
		{#snippet trigger({ props })}
			<Button {...props} variant="outline"><BrushCleaningIcon /> Clean board</Button>
		{/snippet}
	</ConfirmAction>
</div>
