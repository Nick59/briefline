<script lang="ts">
	import { ReorderMenu } from '#lib/shared/ui/reorder-menu/index.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import { useEpicOrder } from '#lib/features/reorder-epics/index.ts';
	import { resolve } from '$app/paths';
	import type { EpicSummary, Task, Project } from '#lib/shared/domain/types.ts';
	import { Sortable, type DropEvent } from '#lib/shared/lib/dnd/index.ts';
	import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
	import TimelineEpic from './TimelineEpic.svelte';

	let {
		epics,
		project
	}: { epics: (EpicSummary & { tasks: Task[] })[]; project: Pick<Project, 'key' | 'teamSlug'> } =
		$props();
	const epicOrder = useEpicOrder(() => epics);
	async function moveTask(id: string, zone: string, beforeId: string | null) {
		await runOperation(
			'move_task',
			{ task: id, epic: zone, beforeTask: beforeId },
			{ success: 'Task moved' }
		);
	}
	const taskSortable = new Sortable({
		ondrop: ({ id, zone, beforeId }) => moveTask(id, zone, beforeId)
	});
	const zone = 'project-epics';
	const sortable = new Sortable({ ondrop: drop });
	const dropBefore = $derived(sortable.over?.zone === zone ? sortable.over.beforeId : undefined);
	function drop({ id, beforeId }: DropEvent) {
		return epicOrder.move(id, beforeId);
	}
	const ordered = $derived(epicOrder.epics);
</script>

<div {@attach sortable.zone(zone)}>
	{#each ordered as epic, index (epic.id)}
		{#if dropBefore === epic.id}<div
				class="h-0.5 rounded-full bg-brand"
				aria-hidden="true"
			></div>{/if}
		<div
			role="group"
			aria-label={epic.title}
			data-epic-id={epic.id}
			{@attach sortable.item(epic.id, zone)}
			class="relative min-w-0 rounded-md bg-background sm:pl-6 {sortable.active?.id === epic.id
				? 'opacity-40'
				: ''}"
		>
			<div class="absolute top-1 left-0 hidden sm:block">
				<span
					class="cursor-grab touch-manipulation px-1 text-muted-foreground select-none [-webkit-touch-callout:none]"
					title="Drag to reorder"
					aria-hidden="true"><GripVerticalIcon class="size-4" /></span
				>
			</div>
			<ol>
				<TimelineEpic
					{epic}
					{taskSortable}
					{moveTask}
					destinations={ordered}
					{index}
					{project}
					isLast={index === ordered.length - 1}
					href={resolve('/projects/[team]/[project]/epics/[epic]', {
						team: project.teamSlug,
						project: project.key,
						epic: epic.key
					})}
				>
					{#snippet actions()}
						{#if ordered.length > 1}
							<ReorderMenu
								label="Reorder {epic.title}"
								canUp={index > 0}
								canDown={index < ordered.length - 1}
								onmove={(direction) =>
									epicOrder.move(epic.id, ordered[index + (direction === -1 ? -1 : 2)]?.id ?? null)}
							/>
						{/if}
					{/snippet}
				</TimelineEpic>
			</ol>
		</div>
	{/each}
	{#if dropBefore === null}<div class="h-0.5 rounded-full bg-brand" aria-hidden="true"></div>{/if}
</div>
