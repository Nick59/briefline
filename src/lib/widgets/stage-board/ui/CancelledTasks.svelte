<script lang="ts">
	import { resolve } from '$app/paths';
	import { TaskCard } from '#lib/entities/task/index.ts';
	import type { Task } from '#lib/shared/domain/types.ts';

	interface Props {
		tasks: Task[];
		projectKey: string;
		epicKey: string;
	}

	let { tasks, projectKey, epicKey }: Props = $props();
</script>

<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
	{#each tasks as task (task.id)}
		<TaskCard
			{task}
			href={resolve('/projects/[project]/epics/[epic]/tasks/[task]', {
				project: projectKey,
				epic: epicKey,
				task: task.key
			})}
		/>
	{/each}
</div>
