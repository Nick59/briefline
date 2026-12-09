import { PROJECT_ZONE } from '#lib/features/reorder-projects/index.ts';
import { groupByTeam, type TeamGroup } from './group-by-team.ts';

export interface NavTeam {
	id: string;
	name: string;
	isPersonal?: boolean;
}

/** Team groups in the sidebar; with a single team (or none) the projects stay ungrouped. */
export function navGroups<T extends { teamId: string }>(
	projects: T[],
	teams: NavTeam[]
): { grouped: boolean; groups: TeamGroup<T>[] } {
	const grouped = teams.length > 1 && projects.length > 0;
	return {
		grouped,
		groups: grouped
			? groupByTeam(
					projects,
					teams.map((team) => ({ id: team.id, name: team.isPersonal ? 'Personal' : team.name }))
				)
			: [{ teamId: '', name: '', projects }]
	};
}

// Each team is its own drop zone, so a drag never moves a project into another team.
export const zoneOf = (teamId: string) => (teamId ? `${PROJECT_ZONE}:${teamId}` : PROJECT_ZONE);
