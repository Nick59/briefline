import type { Epic, Project, Spec, Task, TaskComment } from '#lib/shared/domain/types.ts';
import { NotFoundError } from '../../core/errors.ts';
import type { PlanningRepositories } from './repositories.ts';

/** What other slices may read from Planning. */
export interface PlanningLookup {
	findProject(idOrKey: string, lock?: boolean): Promise<Project | undefined>;
	findEpic(idOrKey: string, lock?: boolean | 'share'): Promise<Epic | undefined>;
	findTask(idOrKey: string, lock?: boolean): Promise<Task | undefined>;
	findProjectsByKey(key: string): Promise<Project[]>;
	findEpicsByKey(key: string): Promise<Epic[]>;
	findTasksByKey(key: string): Promise<Task[]>;
	findSpec(id: string): Promise<Spec | undefined>;
	findComment(id: string): Promise<TaskComment | undefined>;
	listProjects(): Promise<Project[]>;
	listEpicsByProject(projectId: string): Promise<Epic[]>;
	listTasksByEpic(epicId: string): Promise<Task[]>;
	findEpicsByExternalKey(keys: string[]): Promise<Epic[]>;
	findTasksByExternalKey(keys: string[]): Promise<Task[]>;
	searchTasksByText(text: string, limit: number): Promise<Task[]>;
}

export function planningLookup(repos: PlanningRepositories): PlanningLookup {
	return {
		findProject: (idOrKey, lock) => repos.projects.find(idOrKey, lock),
		findEpic: (idOrKey, lock) => repos.epics.find(idOrKey, lock),
		findTask: (idOrKey, lock) => repos.tasks.find(idOrKey, lock),
		findProjectsByKey: (key) => repos.projects.findByKey(key),
		findEpicsByKey: (key) => repos.epics.findByKey(key),
		findTasksByKey: (key) => repos.tasks.findByKey(key),
		findSpec: (id) => repos.specs.find(id),
		findComment: (id) => repos.comments.find(id),
		listProjects: () => repos.projects.list(),
		listEpicsByProject: (projectId) => repos.epics.listByProject(projectId),
		listTasksByEpic: (epicId) => repos.tasks.listByEpic(epicId),
		findEpicsByExternalKey: (keys) => repos.epics.findByExternalKey(keys),
		findTasksByExternalKey: (keys) => repos.tasks.findByExternalKey(keys),
		searchTasksByText: (text, limit) => repos.tasks.searchByText(text, limit)
	};
}

export async function requireProject(
	planning: PlanningLookup,
	idOrKey: string,
	lock = false
): Promise<Project> {
	const project = await planning.findProject(idOrKey, lock);
	if (!project) throw new NotFoundError('Project', idOrKey);
	return project;
}

export async function requireEpic(
	planning: PlanningLookup,
	idOrKey: string,
	lock: boolean | 'share' = false
): Promise<Epic> {
	const epic = await planning.findEpic(idOrKey, lock);
	if (!epic) throw new NotFoundError('Epic', idOrKey);
	return epic;
}

export async function requireTask(
	planning: PlanningLookup,
	idOrKey: string,
	lock = false
): Promise<Task> {
	const task = await planning.findTask(idOrKey, lock);
	if (!task) throw new NotFoundError('Task', idOrKey);
	return task;
}
