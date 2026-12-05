<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { page } from '$app/state';
	import type { EpicSummary, ProjectSummary } from '#lib/shared/domain/types.ts';
	import { CreateProjectDialog } from '#lib/features/project-form/index.ts';
	import { useProjectOrder } from '#lib/features/reorder-projects/index.ts';
	import { useEpicNav } from '../model/epic-nav.svelte.ts';
	import { navGroups, type NavTeam } from '../model/nav-groups.ts';
	import ProjectGroup from './ProjectGroup.svelte';

	interface Props {
		projects: ProjectSummary[];
		activeProjectKey: string | null;
		activeEpics: EpicSummary[];
		onnavigate?: () => void;
	}

	let { projects, activeProjectKey, activeEpics, onnavigate }: Props = $props();
	const epicNav = useEpicNav(
		() => activeEpics,
		() => activeProjectKey
	);
	const order = useProjectOrder(() => projects);
	const { sortable } = order;
	const nav = $derived(navGroups(order.projects, (page.data.teams ?? []) as NavTeam[]));
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<div class="flex shrink-0 items-center justify-between px-2 pb-1">
		<p class="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Projects</p>
		<CreateProjectDialog>
			{#snippet trigger({ props })}
				<button
					{...props}
					class="grid size-6 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
					aria-label="New project"
				>
					<PlusIcon class="size-3.5" />
				</button>
			{/snippet}
		</CreateProjectDialog>
	</div>

	<div
		class="flex min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--border)_transparent] flex-col overflow-y-auto"
	>
		{#each nav.groups as group (group.teamId)}
			<ProjectGroup
				{group}
				showLabel={nav.grouped}
				{sortable}
				{epicNav}
				{activeProjectKey}
				{onnavigate}
			/>
		{/each}
	</div>
</div>
