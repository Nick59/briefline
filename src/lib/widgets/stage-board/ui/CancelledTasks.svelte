<script lang="ts">
	import { resolve } from '$app/paths';
	import { TaskCard } from '#lib/entities/task/index.ts';
	import type { Task, Project } from '#lib/shared/domain/types.ts';

	interface Props {
		tasks: Task[];
		project: Pick<Project, 'key' | 'teamSlug'>;
		epicKey: string;
	}

	let { tasks, project, epicKey }: Props = $props();
</script>

<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
	{#each tasks as task (task.id)}
		<TaskCard
			{task}
			href={resolve('/projects/[team]/[project]/epics/[epic]/tasks/[task]', {
				team: project.teamSlug,
				project: project.key,
				epic: epicKey,
				task: task.key
			})}
		/>
	{/each}
</div>
