import { NotFoundError } from './errors.ts';
import { currentViewer, viewerTeams } from './viewer.ts';

/** Identity's answer to "which team is this user's default one". */
export type DefaultTeamLookup = (userId: string) => Promise<string | undefined>;

/** The team a new project or connection goes to: the one asked for when the viewer belongs to it, else their default team. */
export async function requireTeam(
	defaultTeam: DefaultTeamLookup,
	teamId?: string | null
): Promise<string> {
	const teams = viewerTeams();
	if (teamId) {
		if (teams && !teams.includes(teamId)) throw new NotFoundError('Team', teamId);
		return teamId;
	}
	const fallback = await defaultTeam(currentViewer().userId);
	if (!fallback) throw new NotFoundError('Team', 'default');
	return fallback;
}
