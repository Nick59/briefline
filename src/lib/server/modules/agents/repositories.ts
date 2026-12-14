import type { ActivityRepository } from '../activity/repository.ts';
import type { InboxRepository } from '../inbox/repository.ts';
import type { SessionRepository } from '../sessions/repository.ts';

/** The repositories of the Agents and activity slice. Only that slice's services may hold them. */
export interface AgentsRepositories {
	activity: ActivityRepository;
	inbox: InboxRepository;
	sessions: SessionRepository;
}
