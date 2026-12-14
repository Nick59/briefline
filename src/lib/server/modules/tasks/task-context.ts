import type { Epic, Task } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningLookup } from '../planning/lookup.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';

export interface TaskContext {
	deps: ServiceDeps;
	repos: PlanningRepositories;
	lookup: PlanningLookup;
}

export async function emitTaskEvent(
	ctx: TaskContext,
	type: 'task.created' | 'task.updated' | 'task.deleted',
	epic: Epic,
	task: Task,
	actor: string | null,
	fields?: string[]
) {
	await ctx.deps.events.emit({
		type,
		projectId: epic.projectId,
		epicId: epic.id,
		taskId: type === 'task.deleted' ? null : task.id,
		actor,
		data: { key: task.key, title: task.title, fields }
	});
}
