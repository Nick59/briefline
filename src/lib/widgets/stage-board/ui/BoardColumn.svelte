<script lang="ts">
	import { resolve } from '$app/paths';
	import LockKeyholeIcon from '@lucide/svelte/icons/lock-keyhole';
	import { STATUS_LABELS, type Stage, type WorkStatus } from '#lib/shared/domain/constants.ts';
	import type { Task, Project } from '#lib/shared/domain/types.ts';
	import { stageTone } from '#lib/shared/config/tokens/index.ts';
	import * as Menu from '#lib/shared/ui/primitives/dropdown-menu/index.js';
	import type { Sortable } from '#lib/shared/lib/dnd/index.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { StatusIcon } from '#lib/entities/work-status/index.ts';
	import { TaskCard } from '#lib/entities/task/index.ts';
	import { StageStatusMenu } from '#lib/features/change-task-status/index.ts';

	interface Props {
		lockReason?: string | null;
		stage: Stage;
		status: WorkStatus;
		tasks: Task[];
		project: Pick<Project, 'key' | 'teamSlug'>;
		epicKey: string;
		sortable: Sortable;
		onreorder: (taskId: string, beforeId: string | null) => Promise<void>;
	}

	let {
		stage,
		status,
		tasks,
		project,
		epicKey,
		sortable,
		onreorder,
		lockReason = null
	}: Props = $props();

	const zone = $derived(`${stage}:${status}`);
	const refusesDrop = $derived(
		!!lockReason && sortable.active !== null && sortable.active.zone !== zone
	);
	const isTarget = $derived(
		!refusesDrop && sortable.active !== null && sortable.over?.zone === zone
	);
	const dropBefore = $derived(isTarget ? sortable.over!.beforeId : undefined);
</script>

{#snippet dropLine()}
	<div class="-my-1 h-0.5 rounded-full bg-brand" aria-hidden="true"></div>
{/snippet}

<section
	class={cn(
		'relative flex min-h-28 min-w-0 flex-col gap-2 rounded-xl border border-transparent bg-sunken p-2 transition-colors duration-(--duration-fast) lg:min-h-48',
		isTarget && 'border-brand/40 bg-brand/5'
	)}
	aria-label="{STATUS_LABELS[status]}: {tasks.length} tasks"
	{@attach sortable.zone(zone)}
>
	<header class="flex items-center gap-2 px-1.5 pt-1 text-xs font-medium">
		<StatusIcon {status} tone={status === 'todo' ? undefined : stageTone[stage]} size={13} />
		{STATUS_LABELS[status]}
		<span class="font-mono text-muted-foreground tabular-nums">{tasks.length}</span>
	</header>
	{#each tasks as task, index (task.id)}
		{#if dropBefore === task.id}{@render dropLine()}{/if}
		<TaskCard
			{task}
			href={resolve('/projects/[team]/[project]/epics/[epic]/tasks/[task]', {
				team: project.teamSlug,
				project: project.key,
				epic: epicKey,
				task: task.key
			})}
			class={cn(
				'cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]',
				sortable.active?.id === task.id && 'opacity-40'
			)}
			{@attach sortable.item(task.id, zone)}
		>
			{#snippet actions()}
				<StageStatusMenu {task} {stage}>
					{#snippet actions()}
						{#if tasks.length > 1}
							<Menu.Separator />
							<Menu.Item
								disabled={index === 0}
								onSelect={() => void onreorder(task.id, tasks[index - 1].id)}
							>
								Move up
							</Menu.Item>
							<Menu.Item
								disabled={index === tasks.length - 1}
								onSelect={() => void onreorder(task.id, tasks[index + 2]?.id ?? null)}
							>
								Move down
							</Menu.Item>
						{/if}
					{/snippet}
				</StageStatusMenu>
			{/snippet}
		</TaskCard>
	{:else}
		<p
			class={cn(
				'grid flex-1 place-items-center rounded-lg border border-dashed p-4 text-xs text-muted-foreground',
				isTarget && 'border-brand/50 text-brand'
			)}
		>
			No tasks
		</p>
	{/each}
	{#if tasks.length > 0 && dropBefore === null}{@render dropLine()}{/if}
	{#if refusesDrop}
		<div
			class="absolute inset-0 z-10 grid place-items-center rounded-xl bg-background/80 backdrop-blur-[1px]"
			role="status"
		>
			<div class="flex flex-col items-center gap-1.5">
				<LockKeyholeIcon class="size-4" aria-hidden="true" />
				<span class="text-xs font-medium text-muted-foreground">{lockReason}</span>
			</div>
		</div>
	{/if}
</section>
