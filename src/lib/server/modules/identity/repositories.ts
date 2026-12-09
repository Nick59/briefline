import type { InviteRepository } from '../teams/invite-repository.ts';
import type { TeamRepository } from '../teams/repository.ts';
import type { UserRepository } from '../users/repository.ts';

/** The repositories of the Identity slice. Only Identity services may hold them. */
export interface IdentityRepositories {
	users: UserRepository;
	teams: TeamRepository;
	invites: InviteRepository;
}
