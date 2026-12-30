<script lang="ts">
	import FolderKanbanIcon from '@lucide/svelte/icons/folder-kanban';
	import { resolve } from '$app/paths';
	import type { Viewport } from '@xyflow/svelte';
	import type { StampColor } from '#lib/shared/domain/constants.ts';
	import type { Activity, Board, PageView, ProjectSummary } from '#lib/shared/domain/types.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { ReorderMenu } from '#lib/shared/ui/reorder-menu/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { ProjectCard } from '#lib/entities/project/index.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { CreateProjectDialog } from '#lib/features/project-form/index.ts';
	import { PROJECT_ZONE, useProjectOrder } from '#lib/features/reorder-projects/index.ts';
	import { ActivityFeed } from '#lib/widgets/activity-feed/index.ts';
	import { BoardPreview } from '#lib/widgets/whiteboard/index.ts';

	interface Props {
		projects: ProjectSummary[];
		activity: PageView<Activity>;
		board: Board;
		views: Record<string, Viewport>;
		stamps: { label: string; color: StampColor }[];
		teams: { id: string; name: string }[];
	}

	let { projects, activity, board, stamps, views, teams }: Props = $props();

	const order = useProjectOrder(() => projects);
	const { sortable } = order;
	const dropBefore = $derived(sortable.active ? sortable.over?.beforeId : undefined);
</script>

{#snippet dropBar()}
	<div class="absolute inset-x-0 -top-px z-10 h-0.5 bg-brand" aria-hidden="true"></div>
{/snippet}

<div class="space-y-8">
	<PageHeader title="Projects">
		{#snippet description()}
			Track what AI agents plan and ship. Each epic shows a Dev → Tests → Deploy board, with specs
			translated for humans.
		{/snippet}
		{#snippet actions()}<CreateProjectDialog />{/snippet}
	</PageHeader>

	<BoardPreview {board} {stamps} {views} {teams} />

	<div class="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
		<Section title="All projects" count={projects.length}>
			{#if projects.length === 0}
				<EmptyState
					title="No projects yet"
					description="Create one here, or let an agent call save_project over MCP or the API."
				>
					{#snippet icon()}<FolderKanbanIcon />{/snippet}
					{#snippet action()}<CreateProjectDialog />{/snippet}
				</EmptyState>
			{:else}
				<div class="divide-y divide-border border-y" {@attach sortable.zone(PROJECT_ZONE)}>
					{#each order.projects as project, index (project.id)}
						<div class="relative flex min-w-0 items-center">
							{#if dropBefore === project.id}{@render dropBar()}{/if}
							<ProjectCard
								{project}
								href={resolve('/projects/[team]/[project]', {
									team: project.teamSlug,
									project: project.key
								})}
								class={cn(
									'flex-1 cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]',
									sortable.active?.id === project.id && 'opacity-40'
								)}
								{@attach sortable.item(project.id, PROJECT_ZONE)}
							/>
							{#if order.projects.length > 1}
								<ReorderMenu
									label="Reorder {project.name}"
									canUp={index > 0}
									canDown={index < order.projects.length - 1}
									onmove={(direction) =>
										order.move(
											project.id,
											order.projects[index + (direction === -1 ? -1 : 2)]?.id ?? null
										)}
								/>
							{/if}
							{#if dropBefore === null && index === order.projects.length - 1}
								<div
									class="absolute inset-x-0 -bottom-px z-10 h-0.5 bg-brand"
									aria-hidden="true"
								></div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</Section>
		<ActivityFeed
			items={activity.items}
			page={activity.page}
			pageCount={activity.pageCount}
			total={activity.total}
			pageSize={activity.pageSize}
			title="Recent activity"
			projects={Object.fromEntries(projects.map((p) => [p.id, p]))}
		/>
	</div>
</div>
