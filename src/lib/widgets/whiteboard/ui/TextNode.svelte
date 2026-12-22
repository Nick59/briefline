<script lang="ts">
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NodeProps } from '@xyflow/svelte';
	import { untrack } from 'svelte';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { Textarea } from '#lib/shared/ui/primitives/textarea/index.ts';
	import { MarkdownViewer } from '#lib/shared/ui/markdown/index.ts';
	import { BOARD_TEXT_MAX } from '#lib/shared/domain/schemas.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import type { BoardNodeData } from '../model/nodes.ts';
	import CardResizer from './CardResizer.svelte';

	let { data, selected }: NodeProps & { data: BoardNodeData } = $props();
	const text = $derived(data.item.text ?? '');
	let editing = $state(false);
	let draft = $state(untrack(() => data.item.text ?? ''));

	function startEdit() {
		draft = text;
		editing = true;
	}

	function save() {
		editing = false;
		const next = draft.trim();
		if (next && next !== text) data.onedit?.(data.item.id, { text: next });
	}
</script>

<div
	class={cn(
		'group @container relative h-full w-full overflow-hidden rounded-md border bg-card p-3 text-sm text-card-foreground shadow-sm',
		selected && 'ring-2 ring-ring'
	)}
>
	{#if editing}
		<Textarea
			bind:value={draft}
			class="nodrag nowheel min-h-24"
			maxlength={BOARD_TEXT_MAX}
			aria-label="Note text"
			autofocus
			onblur={save}
			onkeydown={(event) => event.key === 'Escape' && (editing = false)}
		/>
	{:else}
		<div class={cn(data.item.height && 'nowheel h-full overflow-auto')}>
			<MarkdownViewer source={text} class="text-[max(0.875rem,7cqw)]!" />
		</div>
	{/if}
	{#if data.editable && !editing}
		<div
			class={cn(
				'nodrag pointer-events-none absolute top-1 right-1 flex opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100',
				selected && 'pointer-events-auto opacity-100'
			)}
		>
			<Button
				variant="ghost"
				size="icon-xs"
				class="pointer-coarse:size-8"
				aria-label="Edit note"
				onclick={startEdit}
			>
				<PencilIcon />
			</Button>
			<Button
				variant="ghost"
				size="icon-xs"
				class="pointer-coarse:size-8"
				aria-label="Remove note"
				onclick={() => data.onremove?.(data.item.id)}
			>
				<XIcon />
			</Button>
		</div>
	{/if}
</div>
{#if data.editable}
	<CardResizer visible={selected} onresize={(w, h) => data.onresize?.(data.item.id, w, h)} />
{/if}
