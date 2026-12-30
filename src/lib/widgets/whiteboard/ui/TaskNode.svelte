<script lang="ts">
	import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
	import XIcon from '@lucide/svelte/icons/x';
	import type { NodeProps } from '@xyflow/svelte';
	import { resolve } from '$app/paths';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { TaskStageStrip } from '#lib/entities/task/index.ts';
	import type { BoardNodeData } from '../model/nodes.ts';
	import CardResizer from './CardResizer.svelte';

	let { data, selected }: NodeProps & { data: BoardNodeData } = $props();
	const task = $derived(data.item.task!);
</script>

<div
	class={cn(
		'group @container relative h-full w-full space-y-1 overflow-hidden rounded-md border bg-card p-3 text-card-foreground shadow-sm',
		selected && 'ring-2 ring-ring'
	)}
>
	<span class="block font-mono text-[max(0.75rem,6cqw)] text-muted-foreground">{task.key}</span>
	<span
		class={cn('block text-[max(0.875rem,7cqw)] font-medium', !data.item.height && 'line-clamp-2')}
	>
		{task.title}
	</span>
	<TaskStageStrip stages={task.stages} />
	{#if data.editable}
		<div
			class={cn(
				'nodrag pointer-events-none absolute top-1 right-1 flex opacity-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100',
				selected && 'pointer-events-auto opacity-100'
			)}
		>
			<Button
				href={resolve('/projects/[team]/[project]/epics/[epic]/tasks/[task]', {
					team: task.teamSlug,
					project: task.projectKey,
					epic: task.epicKey,
					task: task.key
				})}
				target="_blank"
				rel="noopener"
				variant="ghost"
				size="icon-xs"
				class="pointer-coarse:size-8"
				aria-label="Open {task.key} in a new tab"
			>
				<ExternalLinkIcon />
			</Button>
			<Button
				variant="ghost"
				size="icon-xs"
				class="pointer-coarse:size-8"
				aria-label="Remove {task.key} from the board"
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
