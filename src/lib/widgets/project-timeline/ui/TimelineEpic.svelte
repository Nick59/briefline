<script lang="ts">
	import type { Snippet } from 'svelte';
	import { displayKey, displayKeyTitle } from '#lib/shared/domain/display-key.ts';
	import type { Sortable } from '#lib/shared/lib/dnd/index.ts';
	import CalendarIcon from '@lucide/svelte/icons/calendar';
	import { epicDisplayStage } from '#lib/shared/domain/progress.ts';
	import type { EpicSummary, Task, Project } from '#lib/shared/domain/types.ts';
	import { formatDate, pluralize } from '#lib/shared/lib/format.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { KeyChip } from '#lib/shared/ui/key-chip/index.ts';
	import { resolve } from '$app/paths';
	import TimelineTaskRow from './TimelineTaskRow.svelte';
	import { EpicMarker, ReadinessBadge } from '#lib/entities/epic/index.ts';
	import { StageBadge, StatusBadge } from '#lib/entities/work-status/index.ts';

	interface Props {
		taskSortable: Sortable;
		moveTask: (id: string, zone: string, beforeId: string | null) => Promise<void>;
		destinations: EpicSummary[];
		actions: Snippet;
		epic: EpicSummary & { tasks: Task[] };
		project: Pick<Project, 'key' | 'teamSlug'>;
		index: number;
		isLast: boolean;
		href: string;
	}

	let { epic, index, isLast, href, project, taskSortable, moveTask, destinations, actions }: Props =
		$props();
	const status = $derived(epic.progress.status);
	const movable = $derived(epic.tasks.filter((task) => !task.cancelledAt));
	const stage = $derived(epicDisplayStage(epic.progress));
</script>

<li class="group/epic relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2 sm:gap-x-3">
	{#if !isLast}
		<span
			class={cn(
				'absolute top-7 bottom-0 left-[calc(0.875rem-1px)] w-(--timeline-rail)',
				status === 'done' ? 'bg-status-done/60' : 'bg-border'
			)}
			aria-hidden="true"
		></span>
	{/if}
	<EpicMarker {status} {index} {stage} />
	<div class="min-w-0 pb-8">
		<div class="flex items-start gap-1">
			<div class="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-2">
				<KeyChip value={displayKey(epic)} title={displayKeyTitle(epic)} />
				<h3 class="min-w-0 text-sm font-semibold wrap-anywhere">
					<a {href} class="hover:underline focus-visible:underline focus-visible:outline-none"
						>{epic.title}</a
					>
				</h3>
				{#if stage}
					<StageBadge {stage} />
				{:else}
					<StatusBadge {status} />
				{/if}
				<ReadinessBadge
					openQuestions={epic.openQuestions}
					questionCount={epic.questionCount}
					specsApproved={!epic.specsRequired || !!epic.specsApprovedAt}
				/>
			</div>
			{@render actions()}
		</div>
		<p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:gap-x-3">
			<span>{pluralize(epic.taskCount, 'task')}</span>
			{#if epic.targetDate}
				<span class="inline-flex items-center gap-1"
					><CalendarIcon class="size-3" />{formatDate(epic.targetDate, true)}</span
				>
			{/if}
		</p>
		{#if epic.summary}
			<p class="mt-1 line-clamp-2 text-sm wrap-anywhere text-muted-foreground">{epic.summary}</p>
		{/if}
		<ul class="mt-2 flex min-h-10 flex-col gap-1 sm:-mx-2" {@attach taskSortable.zone(epic.id)}>
			{#if !epic.tasks.length}<li class="px-2 py-2 text-xs text-muted-foreground">No tasks</li>{/if}
			{#each epic.tasks as task (task.id)}
				{@const taskIndex = movable.findIndex((item) => item.id === task.id)}
				{#if taskSortable.over?.zone === epic.id && taskSortable.over.beforeId === task.id}<li
						class="h-0.5 bg-brand"
						aria-hidden="true"
					></li>{/if}
				<TimelineTaskRow
					sortable={taskSortable}
					zone={epic.id}
					{task}
					canUp={taskIndex > 0}
					canDown={taskIndex >= 0 && taskIndex < movable.length - 1}
					onmove={(direction) =>
						moveTask(
							task.id,
							epic.id,
							movable[taskIndex + (direction === -1 ? -1 : 2)]?.id ?? null
						)}
					destinations={destinations.filter((destination) => destination.id !== epic.id)}
					ontransfer={(id) => moveTask(task.id, id, null)}
					href={resolve('/projects/[team]/[project]/epics/[epic]/tasks/[task]', {
						team: project.teamSlug,
						project: project.key,
						epic: epic.key,
						task: task.key
					})}
				/>
			{/each}
			{#if taskSortable.over?.zone === epic.id && taskSortable.over.beforeId === null}<li
					class="h-0.5 bg-brand"
					aria-hidden="true"
				></li>{/if}
		</ul>
	</div>
</li>
