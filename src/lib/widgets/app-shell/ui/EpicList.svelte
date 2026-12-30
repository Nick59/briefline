<script lang="ts">
	import LockKeyholeIcon from '@lucide/svelte/icons/lock-keyhole';
	import SettingsIcon from '@lucide/svelte/icons/settings-2';
	import { slide } from 'svelte/transition';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { EpicSummary, Project } from '#lib/shared/domain/types.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { epicDisplayStage } from '#lib/shared/domain/progress.ts';
	import { stageTone, statusTone } from '#lib/shared/config/tokens/index.ts';
	import { ReorderMenu } from '#lib/shared/ui/reorder-menu/index.ts';
	import { StatusIcon } from '#lib/entities/work-status/index.ts';
	import { ReadinessBadge } from '#lib/entities/epic/index.ts';
	import { pathIsWithin } from '#lib/shared/lib/path-match.ts';
	import { EPIC_ZONE, type EpicNav } from '../model/epic-nav.svelte.ts';
	import DropLine from './DropLine.svelte';

	interface Props {
		nav: EpicNav;
		project: Pick<Project, 'key' | 'teamSlug'>;
		onnavigate?: () => void;
	}

	let { nav, project, onnavigate }: Props = $props();
	const path = $derived(page.url.pathname);
	const sortable = $derived(nav.sortable);

	const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

{#snippet epicRow(epic: EpicSummary, index: number)}
	{@const stage = epicDisplayStage(epic.progress)}
	{@const epicHref = resolve('/projects/[team]/[project]/epics/[epic]', {
		team: project.teamSlug,
		project: project.key,
		epic: epic.key
	})}
	<li transition:slide|local={{ duration: reduceMotion() ? 0 : 150 }}>
		{#if nav.dropBefore === epic.id}<DropLine />{/if}
		<div class="flex items-center">
			<a
				href={epicHref}
				title={epic.title}
				{@attach sortable.item(epic.id, EPIC_ZONE)}
				onclick={onnavigate}
				aria-current={pathIsWithin(path, epicHref) ? 'page' : undefined}
				class={cn(
					'flex min-h-10 min-w-0 flex-1 cursor-grab touch-manipulation items-start gap-2 rounded-md px-2 py-0.5 text-[13px] text-muted-foreground transition-colors duration-150 select-none [-webkit-touch-callout:none] hover:bg-sidebar-accent hover:text-foreground sm:pointer-fine:min-h-7',
					sortable.active?.id === epic.id && 'opacity-40',
					pathIsWithin(path, epicHref) && 'bg-sidebar-accent text-foreground'
				)}
			>
				<span class="mt-1 flex shrink-0">
					<StatusIcon
						status={epic.progress.status}
						tone={stage ? stageTone[stage] : statusTone[epic.progress.status]}
						size={12}
					/>
				</span>
				<span class="line-clamp-2 min-w-0 break-words">{epic.title}</span>
				<div class="ml-auto flex shrink-0 items-center gap-1.5 self-center">
					{#if epic.specsRequired && !epic.specsApprovedAt}
						<span
							role="img"
							aria-label="Specs not approved"
							title="Specs not approved — tasks can't start"
						>
							<LockKeyholeIcon class="size-3.5 text-muted-foreground/60" aria-hidden="true" />
						</span>
					{/if}
					<ReadinessBadge
						compact
						openQuestions={epic.openQuestions}
						questionCount={epic.questionCount}
						specsApproved={!epic.specsRequired || !!epic.specsApprovedAt}
					/>
				</div>
			</a>
			{#if nav.visibleEpics.length > 1}
				<ReorderMenu
					label="Reorder {epic.title}"
					canUp={index > 0}
					canDown={index < nav.visibleEpics.length - 1}
					onmove={(direction) =>
						nav.move(epic.id, nav.visibleEpics[index + (direction === -1 ? -1 : 2)]?.id ?? null)}
				/>
			{/if}
		</div>
	</li>
{/snippet}

<ul
	class="my-1 ml-3 min-h-0 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] space-y-0.5 overflow-y-auto overscroll-contain border-l pl-1.5"
	{@attach sortable.zone(EPIC_ZONE)}
>
	{#each nav.visibleEpics as epic, index (epic.id)}
		{@render epicRow(epic, index)}
	{:else}
		<li class="px-2 py-1 text-xs text-muted-foreground">
			{nav.epics.length > 0 ? 'All epics done' : 'No epics yet'}
		</li>
	{/each}
	{#if nav.dropBefore === null}
		<li aria-hidden="true"><DropLine /></li>
	{/if}
	<li>
		<a
			href={resolve('/projects/[team]/[project]/settings', {
				team: project.teamSlug,
				project: project.key
			})}
			onclick={onnavigate}
			class="flex items-center gap-2 rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors duration-150 hover:bg-sidebar-accent hover:text-foreground"
		>
			<SettingsIcon class="size-3" />Settings
		</a>
	</li>
</ul>
