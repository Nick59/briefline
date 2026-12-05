import type { ConnectionRepository } from './connection-repository.ts';
import type { TicketCommentRepository } from './comment-link-repository.ts';
import type { DescriptionHashRepository } from './description-hash-repository.ts';
import type { SyncJobRepository } from './repository.ts';

export interface TicketingRepositories {
	syncJobs: SyncJobRepository;
	connections: ConnectionRepository;
	ticketComments: TicketCommentRepository;
	descriptionHashes: DescriptionHashRepository;
}
