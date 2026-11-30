import type { Epic, Project, Task } from '#lib/shared/domain/types.ts';
import type { Repositories } from './deps.ts';
import { NotFoundError } from './errors.ts';
import { currentViewer, viewerTeams } from './viewer.ts';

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
	lock: boolean | 'share' = false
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

/** The team a new project or connection goes to: the one asked for when the viewer belongs to it, else their personal team. */
export async function requireTeam(repos: Repositories, teamId?: string | null): Promise<string> {
	const teams = viewerTeams();
	if (teamId) {
		if (teams && !teams.includes(teamId)) throw new NotFoundError('Team', teamId);
		return teamId;
	}
	const personal = await repos.teams.personalTeamId(currentViewer().userId);
	if (!personal) throw new NotFoundError('Team', 'personal');
	return personal;
}
