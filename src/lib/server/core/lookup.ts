import type { Epic, Project, Task } from '#lib/shared/domain/types.ts';
import type { Repositories } from './deps.ts';
import { NotFoundError } from './errors.ts';

export async function requireProject(
	repos: Repositories,
	idOrKey: string,
	lock = false
): Promise<Project> {
	const project = await repos.projects.find(idOrKey, lock);
	if (!project) throw new NotFoundError('Project', idOrKey);
	return project;
}

export async function requireEpic(
	repos: Repositories,
	idOrKey: string,
	lock = false
): Promise<Epic> {
	const epic = await repos.epics.find(idOrKey, lock);
	if (!epic) throw new NotFoundError('Epic', idOrKey);
	return epic;
}

export async function requireTask(
	repos: Repositories,
	idOrKey: string,
	lock = false
): Promise<Task> {
	const task = await repos.tasks.find(idOrKey, lock);
	if (!task) throw new NotFoundError('Task', idOrKey);
	return task;
}
