<script lang="ts">
	import { displayKey } from '#lib/shared/domain/display-key.ts';
	import type { EpicDetail, Project } from '#lib/shared/domain/types.ts';
	import LinkIcon from '@lucide/svelte/icons/link';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { resolve } from '$app/paths';
	import { taskOverallStatus } from '#lib/shared/domain/progress.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ActionGroup } from '#lib/shared/ui/action-group/index.ts';
	import { ArchiveEpicButton, RestoreEpicButton } from '#lib/features/archive-epics/index.ts';
	import { EpicFormDialog } from '#lib/features/epic-form/index.ts';
	import { TaskFormDialog } from '#lib/features/task-form/index.ts';
	import { LinkTicketDialog } from '#lib/features/link-ticket/index.ts';
	import { SyncNowButton } from '#lib/features/sync-ticket/index.ts';
	import { NewThreadDialog, ThreadsDialog } from '#lib/features/epic-threads/index.ts';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';

	interface Props {
		epic: EpicDetail;
		project: Project;
		questionsOpen?: boolean;
		focusQuestion?: string | null;
	}

	let {
		epic,
		project,
		questionsOpen = $bindable(false),
		focusQuestion = $bindable(null)
	}: Props = $props();
</script>

<ActionGroup label="Epic actions" class="md:justify-end">
	<TaskFormDialog {project} epicId={epic.id}>
		{#snippet trigger({ props })}
			<Button {...props} size="sm"><PlusIcon />New task</Button>
		{/snippet}
	</TaskFormDialog>
	<ThreadsDialog threads={epic.questions} bind:open={questionsOpen} bind:focus={focusQuestion} />
	<NewThreadDialog epicId={epic.id} />
	<LinkTicketDialog
		target={{ type: 'epic', id: epic.id }}
		current={epic.externalRef}
		defaultProvider={project.ticketing?.provider ?? null}
	>
		{#snippet trigger({ props })}
			<Button {...props} variant="outline" size="sm"
				><LinkIcon />{epic.externalRef ? 'Ticket' : 'Link ticket'}</Button
			>
		{/snippet}
	</LinkTicketDialog>
	{#if epic.externalRef}<SyncNowButton epicId={epic.id} />{/if}
	{#if epic.archivedAt}<RestoreEpicButton {epic} />{:else}<ArchiveEpicButton
			{epic}
			openTasks={epic.tasks.filter((t) => !t.cancelledAt && taskOverallStatus(t.stages) !== 'done')
				.length}
		/>{/if}
	<EpicFormDialog {project} {epic}>
		{#snippet trigger({ props })}
			<Button {...props} variant="outline" size="sm"><PencilIcon />Edit</Button>
		{/snippet}
	</EpicFormDialog>
	<DeleteButton
		operation="delete_epic"
		input={{ epic: epic.id }}
		what="epic {displayKey(epic)}"
		actionLabel="Delete epic"
		consequence="Its tasks and specs are deleted too. Linked tickets are not touched."
		redirectTo={resolve('/projects/[team]/[project]', {
			team: project.teamSlug,
			project: project.key
		})}
	/>
</ActionGroup>
