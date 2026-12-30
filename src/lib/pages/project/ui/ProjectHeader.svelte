<script lang="ts">
	import type { Snippet } from 'svelte';
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import SettingsIcon from '@lucide/svelte/icons/settings-2';
	import { resolve } from '$app/paths';
	import { ActionGroup } from '#lib/shared/ui/action-group/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ArchiveDoneEpicsButton } from '#lib/features/archive-epics/index.ts';

	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { KeyChip } from '#lib/shared/ui/key-chip/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { TicketPullStatus } from '#lib/features/pull-tickets/index.ts';
	import { ProjectSpecsDialog } from '#lib/widgets/spec-panel/index.ts';
	import type { Project, Spec, SpecSummary } from '#lib/shared/domain/types.ts';
	import type { PullStatus } from '#lib/shared/domain/pull-status.ts';

	interface Props {
		project: Project;
		specs: SpecSummary[];
		selectedSpec: Spec | null;
		pullStatus: PullStatus | null;
		doneCount: number;
		newEpic: Snippet;
	}

	let { project, specs, selectedSpec, pullStatus, doneCount, newEpic }: Props = $props();
	let specsOpen = $state(false);
</script>

<PageHeader title={project.name}>
	{#snippet titleAddon()}
		{#if pullStatus}<TicketPullStatus projectId={project.id} initial={pullStatus} />{/if}
	{/snippet}
	{#snippet eyebrow()}
		<KeyChip value={project.key} />
		{#if project.ticketing.provider}<ToneBadge tone="neutral" variant="dot"
				>Tickets synced with {project.ticketing.provider}</ToneBadge
			>{/if}
	{/snippet}
	{#snippet description()}
		<div class="wrap-anywhere">{project.description}</div>
		<div class="mt-3 hidden sm:block">
			<ProjectSpecsDialog
				projectId={project.id}
				{specs}
				selected={selectedSpec}
				bind:open={specsOpen}
			/>
		</div>
	{/snippet}
	{#snippet actions()}
		<ActionGroup label="Project actions" class="md:justify-end">
			<Button
				variant="outline"
				size="sm"
				class="sm:hidden"
				aria-haspopup="dialog"
				onclick={() => (specsOpen = true)}><FileTextIcon />Specs · {specs.length}</Button
			>
			<ArchiveDoneEpicsButton projectId={project.id} count={doneCount} />
			<Button
				href={resolve('/projects/[team]/[project]/settings', {
					team: project.teamSlug,
					project: project.key
				})}
				variant="outline"><SettingsIcon />Settings</Button
			>
			{@render newEpic()}
		</ActionGroup>
	{/snippet}
</PageHeader>
