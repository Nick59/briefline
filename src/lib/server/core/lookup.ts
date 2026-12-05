import type { Repositories } from './deps.ts';
import { NotFoundError } from './errors.ts';
import { currentViewer, viewerTeams } from './viewer.ts';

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
