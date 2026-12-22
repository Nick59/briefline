<script lang="ts">
	import { authorLabel } from '#lib/shared/domain/actors.ts';
	import { displayKey, displayKeyTitle } from '#lib/shared/domain/display-key.ts';
	import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import HandIcon from '@lucide/svelte/icons/hand';
	import UserIcon from '@lucide/svelte/icons/user-round';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { STAGES } from '#lib/shared/domain/constants.ts';
	import { taskOverallStatus } from '#lib/shared/domain/progress.ts';
	import type {
		Activity,
		PageView,
		Project,
		Spec,
		TaskDetail,
		TaskReminder
	} from '#lib/shared/domain/types.ts';
	import { formatDate, relativeTime } from '#lib/shared/lib/format.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { KeyChip } from '#lib/shared/ui/key-chip/index.ts';
	import { MarkdownViewer } from '#lib/shared/ui/markdown/index.ts';
	import { StatusBadge } from '#lib/entities/work-status/index.ts';
	import { PriorityBadge } from '#lib/entities/task/index.ts';
	import { ExternalTicketBadge } from '#lib/entities/epic/index.ts';
	import { StageStatusControl } from '#lib/features/change-task-status/index.ts';
	import { TaskComments } from '#lib/features/task-comments/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';
	import TaskActions from './TaskActions.svelte';
	import TaskEditMenu from './TaskEditMenu.svelte';
	import { Crumbs } from '#lib/widgets/app-shell/index.ts';
	import { SpecPanel } from '#lib/widgets/spec-panel/index.ts';
	import { ActivityFeed } from '#lib/widgets/activity-feed/index.ts';

	interface Props {
		project: Project;
		task: TaskDetail;
		selectedSpec: Spec | null;
		activity: PageView<Activity>;
		ticketUrl: string | null;
		reminder: TaskReminder | null;
	}

	let { project, task, selectedSpec, activity, ticketUrl, reminder }: Props = $props();
	function scrollToSpecs() {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		document
			.getElementById('task-specs')
			?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
	}
	const epicHref = $derived(
		resolve('/projects/[project]/epics/[epic]', { project: project.key, epic: task.epic.key })
	);
</script>

<div class="space-y-10">
	<div class="space-y-4">
		<Button href={epicHref} variant="ghost" size="xs" class="-ml-2 max-w-full"
			><ArrowLeftIcon /><span class="truncate">{displayKey(task.epic)} · {task.epic.title}</span
			></Button
		>
		<Crumbs
			items={[
				{ label: project.name, href: resolve('/projects/[project]', { project: project.key }) },
				{ label: displayKey(task.epic), href: epicHref, mono: true },
				{ label: displayKey(task), mono: true }
			]}
		/>
		<PageHeader title={task.title} class="wrap-anywhere">
			{#snippet eyebrow()}
				<KeyChip value={displayKey(task)} title={displayKeyTitle(task)} />
				{#if task.cancelledAt}
					<ToneBadge tone="neutral">Cancelled {formatDate(task.cancelledAt)}</ToneBadge>
				{:else}
					<StatusBadge status={taskOverallStatus(task.stages)} />
					{#if task.blockedAt}<ToneBadge tone="warning"
							><HandIcon class="size-3" />Blocked</ToneBadge
						>{/if}
				{/if}
				<PriorityBadge priority={task.priority} />
				{#if task.assignee}<span class="inline-flex min-w-0 items-center gap-1 text-xs"
						><UserIcon class="size-3 shrink-0" /><span>{task.assignee}</span></span
					>{/if}
				{#if task.specs.length > 0}
					<Button variant="outline" size="xs" onclick={scrollToSpecs}
						><FileTextIcon />Specs · {task.specs.length}</Button
					>
				{/if}
				{#if task.externalRef}<ExternalTicketBadge ref={task.externalRef} url={ticketUrl} />{/if}
			{/snippet}
			{#snippet actions()}
				<TaskEditMenu {task} {project} epics={page.data.activeEpics} />
				<TaskActions {task} {reminder} />
				<DeleteButton
					operation="delete_task"
					input={{ task: task.id }}
					what="task {displayKey(task)}"
					consequence="Its specs are deleted too."
					redirectTo={epicHref}
				/>
			{/snippet}
		</PageHeader>
		{#if task.blockedAt}
			<div
				role="status"
				class="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
			>
				<HandIcon class="mt-0.5 size-4 shrink-0" />
				<p class="min-w-0 wrap-anywhere">
					<span class="font-medium"
						>Blocked by {authorLabel(task.blockedBy)}
						{relativeTime(task.blockedAt)}{task.blockReason ? ':' : '.'}</span
					>
					{task.blockReason ?? ''}
				</p>
			</div>
		{/if}
	</div>

	<Section title="Progress">
		{#if task.cancelledAt}
			<p class="mb-2 text-sm text-muted-foreground">
				This task is cancelled and not counted in progress. Restore it to change its stages.
			</p>
		{/if}
		<div class="grid grid-cols-1 gap-2 xl:grid-cols-3">
			{#each STAGES as stage (stage)}
				<StageStatusControl
					{task}
					{stage}
					disabled={!!task.cancelledAt || !!task.blockedAt}
					disabledReason={task.blockedAt
						? 'Blocked: unblock the task to change its stages'
						: undefined}
				/>
			{/each}
		</div>
	</Section>

	{#if task.description || task.summary}
		<Section title="Description">
			<div class="rounded-xl border bg-card p-3 sm:p-5">
				<MarkdownViewer source={task.description || task.summary} />
			</div>
		</Section>
	{/if}

	<div id="task-specs" class="scroll-mt-16 lg:scroll-mt-4">
		<SpecPanel specs={task.specs} selected={selectedSpec} owner={{ type: 'task', id: task.id }} />
	</div>

	<div class="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_20rem]">
		<TaskComments taskId={task.id} comments={task.comments} />
		<ActivityFeed
			items={activity.items}
			page={activity.page}
			pageCount={activity.pageCount}
			total={activity.total}
			pageSize={activity.pageSize}
			query={{ task: task.id }}
		/>
	</div>
</div>
