export interface TeamSummary {
	id: string;
	name: string;
	role: 'owner' | 'member';
	memberCount: number;
	isPersonal: boolean;
	projectCount: number;
	/** Name of the team's ticketing connection, null when it has no sync. */
	sync: string | null;
}
