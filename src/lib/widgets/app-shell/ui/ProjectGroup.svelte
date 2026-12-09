<script lang="ts">
	import ListIcon from '@lucide/svelte/icons/list';
	import SquareCodeIcon from '@lucide/svelte/icons/square-code';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { ProjectSummary } from '#lib/shared/domain/types.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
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
		epicNav: EpicNav;
		activeProjectKey: string | null;
		onnavigate?: () => void;
	}

	let { group, showLabel, sortable, epicNav, activeProjectKey, onnavigate }: Props = $props();
	const path = $derived(page.url.pathname);
	const zone = $derived(zoneOf(group.teamId));
	const dropBefore = $derived(
		sortable.active && sortable.over?.zone === zone ? sortable.over.beforeId : undefined
	);
</script>

{#if showLabel}
	<Sidebar.GroupLabel class="h-6 truncate text-[11px]">{group.name}</Sidebar.GroupLabel>
{/if}
<ul class="flex min-h-0 flex-col gap-0.5" {@attach sortable.zone(zone)}>
	{#each group.projects as project (project.id)}
		{@const active = project.key === activeProjectKey}
		{@const showToggle = active && epicNav.hasDone}
		{@const projectHref = resolve('/projects/[project]', { project: project.key })}
		<li class={active ? 'flex min-h-24 flex-col' : 'shrink-0'}>
			{#if dropBefore === project.id}<DropLine />{/if}
			<div class="relative shrink-0">
				<a
					href={projectHref}
					{@attach sortable.item(project.id, zone)}
					onclick={onnavigate}
					aria-current={path === projectHref ? 'page' : undefined}
					class={cn(
						'flex cursor-grab touch-manipulation items-center gap-2.5 rounded-md px-2 py-1 text-sm transition-colors duration-150 select-none [-webkit-touch-callout:none] hover:bg-sidebar-accent',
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
					<span class={cn('flex shrink-0', showToggle && 'ml-7')}>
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
						class="absolute top-1/2 right-7 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
					>
						{#if epicNav.hideDone}
							<SquareCodeIcon class="size-3.5" aria-hidden="true" />
						{:else}
							<ListIcon class="size-3.5" aria-hidden="true" />
						{/if}
					</button>
				{/if}
			</div>
			{#if active}
				<EpicList nav={epicNav} projectKey={project.key} {onnavigate} />
			{/if}
		</li>
	{:else}
		<li class="px-2 py-1 text-xs text-muted-foreground">No projects yet</li>
	{/each}
	{#if group.projects.length > 0 && dropBefore === null}
		<li aria-hidden="true"><DropLine /></li>
	{/if}
</ul>
