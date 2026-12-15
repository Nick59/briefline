<script lang="ts">
	import XIcon from '@lucide/svelte/icons/x';
	import type { NodeProps } from '@xyflow/svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { TaskStageStrip } from '#lib/entities/task/index.ts';
	import type { BoardNodeData } from '../model/nodes.ts';

	let { data }: NodeProps & { data: BoardNodeData } = $props();
	const task = $derived(data.item.task!);
</script>

<div class="group relative w-56 rounded-md border bg-card p-3 text-card-foreground shadow-sm">
	<a
		href={resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
			project: task.projectKey,
			epic: task.epicKey,
			task: task.key
		})}
		class="block space-y-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
	>
		<span class="font-mono text-xs text-muted-foreground">{task.key}</span>
		<span class="line-clamp-2 block text-sm font-medium">{task.title}</span>
		<TaskStageStrip stages={task.stages} />
	</a>
	{#if data.editable}
		<Button
			variant="ghost"
			size="icon-xs"
			class="nodrag absolute top-1 right-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
			aria-label="Remove {task.key} from the board"
			onclick={() => data.onremove?.(data.item.id)}
		>
			<XIcon />
		</Button>
	{/if}
</div>
