<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import XIcon from '@lucide/svelte/icons/x';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { STAMP_MIME, stampKey, type StampSpec } from '../model/nodes.ts';
	import NewStampDialog from './NewStampDialog.svelte';
	import StampPill from './StampPill.svelte';

	interface Props {
		id: string;
		stamps: StampSpec[];
		removable: StampSpec[];
		onplace: (stamp: StampSpec) => void;
		onsave: (stamp: StampSpec) => void;
		onforget: (stamp: StampSpec) => void;
		class?: string;
	}

	let { id, stamps, removable, onplace, onsave, onforget, class: className }: Props = $props();

	let creating = $state(false);

	function dragstart(event: DragEvent, stamp: StampSpec) {
		if (!event.dataTransfer) return;
		event.dataTransfer.setData(STAMP_MIME, JSON.stringify(stamp));
		event.dataTransfer.effectAllowed = 'copy';
	}
</script>

<div
	{id}
	role="group"
	aria-label="Stamps"
	class={cn(
		'flex max-h-[60vh] w-44 flex-col gap-2 overflow-y-auto rounded-lg border bg-card p-2 shadow-md',
		className
	)}
>
	<ul class="flex flex-col items-start gap-1.5">
		{#each stamps as stamp (stampKey(stamp))}
			<li class="group/stamp flex max-w-full items-center gap-1">
				<button
					type="button"
					draggable="true"
					class="max-w-full cursor-grab rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
					aria-label="Place the {stamp.label} stamp"
					ondragstart={(event) => dragstart(event, stamp)}
					onclick={() => onplace(stamp)}
				>
					<StampPill label={stamp.label} color={stamp.color} />
				</button>
				{#if removable.some((s) => stampKey(s) === stampKey(stamp))}
					<Button
						variant="ghost"
						size="icon-xs"
						class="size-9 group-focus-within/stamp:opacity-100 group-hover/stamp:opacity-100 pointer-fine:opacity-0 sm:pointer-fine:size-6"
						aria-label="Forget the {stamp.label} stamp"
						onclick={() => onforget(stamp)}
					>
						<XIcon />
					</Button>
				{/if}
			</li>
		{/each}
	</ul>
	<Button variant="outline" size="sm" onclick={() => (creating = true)}>
		<PlusIcon />New stamp
	</Button>
</div>

<NewStampDialog bind:open={creating} {onsave} />
