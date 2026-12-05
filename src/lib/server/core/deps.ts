import type { Db } from '../db/connection.ts';
import type { ActivityRepository } from '../modules/activity/repository.ts';
import type { AttachmentRepository } from '../modules/attachments/repository.ts';
import type { CommentRepository } from '../modules/comments/repository.ts';
import type { EpicRepository } from '../modules/epics/repository.ts';
import type { InboxRepository } from '../modules/inbox/repository.ts';
import type { ProfileRepository } from '../modules/profile/repository.ts';
import type { ProjectRepository } from '../modules/projects/repository.ts';
import type { QuestionRepository } from '../modules/questions/repository.ts';
import type { SessionRepository } from '../modules/sessions/repository.ts';
import type { SpecRepository } from '../modules/specs/repository.ts';
import type { TaskRepository } from '../modules/tasks/repository.ts';
import type { ConnectionRepository } from '../modules/ticketing/connection-repository.ts';
import type { TicketCommentRepository } from '../modules/ticketing/comment-link-repository.ts';
import type { DescriptionHashRepository } from '../modules/ticketing/description-hash-repository.ts';
import type { SyncJobRepository } from '../modules/ticketing/repository.ts';
import type { InviteRepository } from '../modules/teams/invite-repository.ts';
import type { TeamRepository } from '../modules/teams/repository.ts';
import type { UserRepository } from '../modules/users/repository.ts';
import type { EventBus } from './events.ts';

export interface Repositories {
	projects: ProjectRepository;
	epics: EpicRepository;
	tasks: TaskRepository;
	comments: CommentRepository;
	attachments: AttachmentRepository;
	specs: SpecRepository;
	questions: QuestionRepository;
	activity: ActivityRepository;
	inbox: InboxRepository;
	sessions: SessionRepository;
	profile: ProfileRepository;
	syncJobs: SyncJobRepository;
	connections: ConnectionRepository;
	ticketComments: TicketCommentRepository;
	descriptionHashes: DescriptionHashRepository;
	users: UserRepository;
	teams: TeamRepository;
	invites: InviteRepository;
}

export interface ServiceDeps {
	db: Db;
	repos: Repositories;
	events: EventBus;
}
