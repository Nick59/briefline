import { NotFoundError } from './errors.ts';
import { currentViewer, viewerTeams } from './viewer.ts';

/** Identity's answer to "which team is this user's personal one". */
export type PersonalTeamLookup = (userId: string) => Promise<string | undefined>;

/** The team a new project or connection goes to: the one asked for when the viewer belongs to it, else their personal team. */
export async function requireTeam(
	personalTeam: PersonalTeamLookup,
	teamId?: string | null
): Promise<string> {
	const teams = viewerTeams();
	if (teamId) {
		if (teams && !teams.includes(teamId)) throw new NotFoundError('Team', teamId);
		return teamId;
	}
	const personal = await personalTeam(currentViewer().userId);
	if (!personal) throw new NotFoundError('Team', 'personal');
	return personal;
}
