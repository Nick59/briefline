<script lang="ts">
	import FileTextIcon from '@lucide/svelte/icons/file-text';
	import { page } from '$app/state';
	import { displayKey } from '#lib/shared/domain/display-key.ts';
	import type { Project, TaskDetail, TaskReminder } from '#lib/shared/domain/types.ts';
	import { ActionGroup } from '#lib/shared/ui/action-group/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { DeleteButton } from '#lib/features/delete-entity/index.ts';
	import TaskActions from './TaskActions.svelte';
	import TaskEditMenu from './TaskEditMenu.svelte';

	interface Props {
		task: TaskDetail;
		project: Project;
		reminder: TaskReminder | null;
		epicHref: string;
		onopenspecs: () => void;
	}

	let { task, project, reminder, epicHref, onopenspecs }: Props = $props();
</script>

<ActionGroup label="Task actions" class="md:justify-end">
	{#if task.specs.length > 0}
		<Button variant="outline" size="xs" class="sm:hidden" onclick={onopenspecs}
			><FileTextIcon />Specs · {task.specs.length}</Button
		>
	{/if}
	<TaskEditMenu {task} {project} epics={page.data.activeEpics} />
	<TaskActions {task} {reminder} />
	<DeleteButton
		operation="delete_task"
		input={{ task: task.id }}
		what="task {displayKey(task)}"
		actionLabel="Delete task"
		consequence="Its specs are deleted too."
		redirectTo={epicHref}
	/>
</ActionGroup>
