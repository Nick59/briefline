<script lang="ts">
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import LinkIcon from '@lucide/svelte/icons/link';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import type { EpicSummary, Project, Task } from '#lib/shared/domain/types.ts';
	import * as DropdownMenu from '#lib/shared/ui/primitives/dropdown-menu/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { TaskFormDialog } from '#lib/features/task-form/index.ts';
	import { LinkTicketDialog } from '#lib/features/link-ticket/index.ts';

	interface Props {
		task: Task;
		project: Project;
		epics: EpicSummary[];
	}

	let { task, project, epics }: Props = $props();

	let editing = $state(false);
	let linking = $state(false);
</script>

<Button
	variant="outline"
	size="sm"
	class="sm:hidden"
	aria-haspopup="dialog"
	onclick={() => (editing = true)}><PencilIcon />Edit task</Button
>
<Button
	variant="outline"
	size="sm"
	class="sm:hidden"
	aria-haspopup="dialog"
	onclick={() => (linking = true)}><LinkIcon />Link ticket</Button
>
<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="outline" size="sm" class="hidden sm:inline-flex"
				><PencilIcon />Edit<ChevronDownIcon /></Button
			>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end">
		<DropdownMenu.Item onSelect={() => (editing = true)}><PencilIcon />Edit task</DropdownMenu.Item>
		<DropdownMenu.Item onSelect={() => (linking = true)}><LinkIcon />Link ticket</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>
<TaskFormDialog {project} epicId={task.epicId} {task} {epics} bind:open={editing} />
<LinkTicketDialog
	target={{ type: 'task', id: task.id }}
	current={task.externalRef}
	defaultProvider={project.ticketing?.provider ?? null}
	bind:open={linking}
/>
