interface Grouped {
	teamId: string;
}

export interface TeamGroup<T extends Grouped> {
	teamId: string;
	name: string;
	projects: T[];
}

/** Splits projects by team, in the order of `teams` (personal first) and keeping each team's project order. Teams with no project are left out. */
export function groupByTeam<T extends Grouped>(
	projects: T[],
	teams: { id: string; name: string }[]
): TeamGroup<T>[] {
	return teams
		.map((team) => ({
			teamId: team.id,
			name: team.name,
			projects: projects.filter((p) => p.teamId === team.id)
		}))
		.filter((group) => group.projects.length > 0);
}
