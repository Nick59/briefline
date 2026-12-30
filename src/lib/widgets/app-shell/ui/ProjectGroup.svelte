<script lang="ts">
	import ListIcon from '@lucide/svelte/icons/list';
	import SquareCodeIcon from '@lucide/svelte/icons/square-code';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { ProjectSummary } from '#lib/shared/domain/types.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { ReorderMenu } from '#lib/shared/ui/reorder-menu/index.ts';
	import { ProgressRing } from '#lib/shared/ui/progress/index.ts';
	import * as Sidebar from '#lib/shared/ui/primitives/sidebar/index.js';
	import type { Sortable } from '#lib/shared/lib/dnd/index.ts';
	import type { EpicNav } from '../model/epic-nav.svelte.ts';
	import type { TeamGroup } from '../model/group-by-team.ts';
	import { zoneOf } from '../model/nav-groups.ts';
	import DropLine from './DropLine.svelte';
	import EpicList from './EpicList.svelte';

	interface Props {
		group: TeamGroup<ProjectSummary>;
		showLabel: boolean;
		sortable: Sortable;
		onmove: (id: string, beforeId: string | null) => Promise<void>;
		epicNav: EpicNav;
		activeProjectId: string | null;
		onnavigate?: () => void;
	}

	let { group, showLabel, sortable, epicNav, activeProjectId, onnavigate, onmove }: Props =
		$props();
	const path = $derived(page.url.pathname);
	const zone = $derived(zoneOf(group.teamId));
	const dropBefore = $derived(
		sortable.active && sortable.over?.zone === zone ? sortable.over.beforeId : undefined
	);
</script>

{#if showLabel}
	<Sidebar.GroupLabel class="h-6 truncate text-[11px]">{group.name}</Sidebar.GroupLabel>
{/if}
<ul class="flex shrink-0 flex-col gap-0.5" {@attach sortable.zone(zone)}>
	{#each group.projects as project, index (project.id)}
		{@const active = project.id === activeProjectId}
		{@const showToggle = active && epicNav.hasDone}
		{@const projectHref = resolve('/projects/[team]/[project]', {
			team: project.teamSlug,
			project: project.key
		})}
		<li class={active ? 'flex min-h-24 flex-col' : 'shrink-0'}>
			{#if dropBefore === project.id}<DropLine />{/if}
			<div class="flex shrink-0 items-center">
				<a
					href={projectHref}
					{@attach sortable.item(project.id, zone)}
					onclick={onnavigate}
					aria-current={path === projectHref ? 'page' : undefined}
					class={cn(
						'flex min-h-10 min-w-0 flex-1 cursor-grab touch-manipulation items-center gap-2.5 rounded-md px-2 py-1 text-sm transition-colors duration-150 select-none [-webkit-touch-callout:none] hover:bg-sidebar-accent sm:pointer-fine:min-h-7',
						sortable.active?.id === project.id && 'opacity-40',
						active && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
					)}
				>
					<span
						class={cn(
							'grid size-5 shrink-0 place-items-center rounded font-mono text-[9px] font-semibold',
							active ? 'bg-brand text-brand-foreground' : 'bg-muted text-muted-foreground'
						)}
					>
						{project.key.slice(0, 3)}
					</span>
					<span class="min-w-0 flex-1 truncate">{project.name}</span>
					<span class="flex shrink-0">
						<ProgressRing
							value={project.progress.percent}
							size={16}
							stroke={2.5}
							tone="status-done"
							showLabel={false}
						/>
					</span>
				</a>
				{#if showToggle}
					<button
						type="button"
						onclick={() => epicNav.toggleHideDone()}
						aria-pressed={epicNav.hideDone}
						aria-label={epicNav.hideDone ? 'Show all epics' : 'Show in-progress epics only'}
						title={epicNav.hideDone ? 'Show all epics' : 'Show in-progress epics only'}
						class="grid size-10 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground sm:pointer-fine:size-7"
					>
						{#if epicNav.hideDone}
							<SquareCodeIcon class="size-3.5" aria-hidden="true" />
						{:else}
							<ListIcon class="size-3.5" aria-hidden="true" />
						{/if}
					</button>
				{/if}
				{#if group.projects.length > 1}
					<ReorderMenu
						label="Reorder {project.name}"
						canUp={index > 0}
						canDown={index < group.projects.length - 1}
						onmove={(direction) =>
							onmove(project.id, group.projects[index + (direction === -1 ? -1 : 2)]?.id ?? null)}
					/>
				{/if}
			</div>
			{#if active}
				<EpicList nav={epicNav} {project} {onnavigate} />
			{/if}
		</li>
	{:else}
		<li class="px-2 py-1 text-xs text-muted-foreground">No projects yet</li>
	{/each}
	{#if group.projects.length > 0 && dropBefore === null}
		<li aria-hidden="true"><DropLine /></li>
	{/if}
</ul>
