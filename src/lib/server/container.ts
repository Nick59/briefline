import type { ServerConfig } from './config.ts';
import type { Db } from './db/connection.ts';
import type { ServiceDeps } from './core/deps.ts';
import type { AgentsRepositories } from './modules/agents/repositories.ts';
import type { IdentityRepositories } from './modules/identity/repositories.ts';
import type { PlanningRepositories } from './modules/planning/repositories.ts';
import type { TicketingRepositories } from './modules/ticketing/repositories.ts';
import type { BoardsRepositories } from './modules/boards/repositories.ts';
import { ArtifactDocRepository } from './modules/artifacts/repository.ts';
import { ArtifactService } from './modules/artifacts/service.ts';
import { ReminderRepository } from './modules/reminders/repository.ts';
import { ReminderService } from './modules/reminders/service.ts';
import { EventBus } from './core/events.ts';
import { ActivityRepository } from './modules/activity/repository.ts';
import { ActivityService } from './modules/activity/service.ts';
import { AttachmentRepository } from './modules/attachments/repository.ts';
import { AttachmentService } from './modules/attachments/service.ts';
import { ClaudeTranslator } from './modules/briefs/claude-translator.ts';
import { BoardRepository } from './modules/boards/repository.ts';
import { StampsRepository } from './modules/boards/stamps-repository.ts';
import { ViewsRepository } from './modules/boards/views-repository.ts';
import { BoardService } from './modules/boards/service.ts';
import { BriefService } from './modules/briefs/service.ts';
import { CommentRepository } from './modules/comments/repository.ts';
import { CommentService } from './modules/comments/service.ts';
import { EpicRepository } from './modules/epics/repository.ts';
import { EpicService } from './modules/epics/service.ts';
import { InboxRepository } from './modules/inbox/repository.ts';
import { InboxService } from './modules/inbox/service.ts';
import { OAuthRepository } from './modules/oauth/repository.ts';
import { OAuthService } from './modules/oauth/service.ts';
import { ProfileRepository } from './modules/profile/repository.ts';
import { PresenceRepository } from './modules/presence/repository.ts';
import { PresenceService } from './modules/presence/service.ts';
import { ProfileService } from './modules/profile/service.ts';
import { SessionStore } from './auth/sessions.ts';
import type { ScryptParams } from './auth/password.ts';
import { seedDemo } from './seed.ts';
import { SEED_SOURCE } from '#lib/shared/domain/actors.ts';
import { asSystem } from './core/viewer.ts';
import { InviteRepository } from './modules/teams/invite-repository.ts';
import { TeamService } from './modules/teams/service.ts';
import { TeamRepository } from './modules/teams/repository.ts';
import { createMailer, type Mailer } from './modules/users/mailer.ts';
import { createOidcClient, type OidcClient } from './modules/users/oidc.ts';
import { UserRepository } from './modules/users/repository.ts';
import { UserService } from './modules/users/service.ts';
import { planningLookup } from './modules/planning/lookup.ts';
import { ProjectRepository } from './modules/projects/repository.ts';
import { ProjectService } from './modules/projects/service.ts';
import { TicketSearchService } from './modules/search/service.ts';
import { QuestionRepository } from './modules/questions/repository.ts';
import { QuestionService } from './modules/questions/service.ts';
import { SessionRepository } from './modules/sessions/repository.ts';
import { SessionService } from './modules/sessions/service.ts';
import { SpecRepository } from './modules/specs/repository.ts';
import { SpecService } from './modules/specs/service.ts';
import { TaskRepository } from './modules/tasks/repository.ts';
import { TaskService } from './modules/tasks/service.ts';
import {
	createDefaultRegistry,
	type TicketProviderRegistry
} from './modules/ticketing/registry.ts';
import { ConnectionRepository } from './modules/ticketing/connection-repository.ts';
import { TicketingConnectionService } from './modules/ticketing/connections.ts';
import { createSecretBox, SECRET_KEY_ENV } from './crypto/secrets.ts';
import { createSafeFetch, parseAllowPrivate } from './http/safe-fetch.ts';
import { TicketCommentRepository } from './modules/ticketing/comment-link-repository.ts';
import { TeamTicketingRepository } from './modules/ticketing/team-ticketing-repository.ts';
import { TeamTicketingService } from './modules/ticketing/team-ticketing.ts';
import { DescriptionHashRepository } from './modules/ticketing/description-hash-repository.ts';
import { SyncJobRepository } from './modules/ticketing/repository.ts';
import { TicketPullService } from './modules/ticketing/pull.ts';
import { TicketSyncService } from './modules/ticketing/service.ts';

export interface ContainerOptions {
	config: ServerConfig;
	env?: Record<string, string | undefined>;
	fetch?: typeof fetch;
	/** Fetches OAuth client metadata documents. */
	clientMetadataFetch?: typeof fetch;
	registry?: TicketProviderRegistry;
	clock?: () => number;
	mailer?: Mailer;
	/** Replaces the client built from `config.oidc`. */
	oidc?: OidcClient | null;
	passwordParams?: ScryptParams;
}

export function createContainer(
	db: Db,
	{
		config,
		env = process.env,
		fetch: fetchImpl = createSafeFetch({
			allowPrivate: parseAllowPrivate(env.BRIEFLINE_ALLOW_PRIVATE_FETCH)
		}),
		clientMetadataFetch = createSafeFetch({ httpsOnly: true, timeoutMs: 5000, maxBytes: 5 * 1024 }),
		registry = createDefaultRegistry(),
		clock = Date.now,
		mailer = createMailer(config.smtp, config.mailFile),
		oidc = createOidcClient(config.oidc),
		passwordParams
	}: ContainerOptions
) {
	const planningRepos: PlanningRepositories = {
		projects: new ProjectRepository(db),
		epics: new EpicRepository(db),
		tasks: new TaskRepository(db),
		specs: new SpecRepository(db),
		questions: new QuestionRepository(db),
		comments: new CommentRepository(db)
	};
	const identityRepos: IdentityRepositories = {
		users: new UserRepository(db),
		teams: new TeamRepository(db),
		invites: new InviteRepository(db)
	};
	const agentsRepos: AgentsRepositories = {
		activity: new ActivityRepository(db),
		inbox: new InboxRepository(db),
		sessions: new SessionRepository(db)
	};
	const boardsRepos: BoardsRepositories = {
		items: new BoardRepository(db),
		stamps: new StampsRepository(db),
		views: new ViewsRepository(db)
	};
	const ticketingRepos: TicketingRepositories = {
		syncJobs: new SyncJobRepository(db),
		connections: new ConnectionRepository(db),
		teamTicketing: new TeamTicketingRepository(db),
		ticketComments: new TicketCommentRepository(db),
		descriptionHashes: new DescriptionHashRepository(db)
	};
	const deps: ServiceDeps = { db, events: new EventBus(db) };
	const planning = planningLookup(planningRepos);
	const defaultTeam = async (userId: string) => (await identityRepos.teams.teamsOf(userId))[0]?.id;

	const briefs = new BriefService(
		config.anthropicApiKey
			? new ClaudeTranslator(config.anthropicApiKey, config.anthropicModel)
			: null
	);
	const attachments = new AttachmentService(
		deps,
		new AttachmentRepository(db),
		planning,
		config.attachmentsDir
	);
	// Rows cascade with their owner; the files are removed afterwards.
	for (const type of ['task.deleted', 'spec.deleted', 'epic.deleted'] as const) {
		deps.events.subscribe(
			async (event) => (event.type === type ? await attachments.sweepOrphans() : undefined),
			{
				afterCommit: true
			}
		);
	}
	const activity = new ActivityService(deps, agentsRepos.activity, planning);
	const inbox = new InboxService(deps, agentsRepos, planning);
	const tasks = new TaskService(deps, planningRepos);

	const oauthRepo = new OAuthRepository(db);
	const users = new UserService(deps, identityRepos, {
		sessions: new SessionStore(db, clock),
		revokeGrants: (userId) => oauthRepo.deleteAllOf(userId),
		mailer,
		clock,
		passwordParams,
		requestLimit: Number(env.BRIEFLINE_REQUEST_LIMIT) || undefined
	});
	const profile = new ProfileService(deps, new ProfileRepository(db), users);

	const specs = new SpecService(deps, planningRepos, profile, briefs);
	const presence = new PresenceService(new PresenceRepository(db), { clock });
	const comments = new CommentService(deps, planningRepos);
	const epics = new EpicService(deps, planningRepos, tasks, specs);
	const secrets = createSecretBox(env[SECRET_KEY_ENV]);
	const projects = new ProjectService(deps, planningRepos, defaultTeam, () =>
		attachments.sweepOrphans()
	);
	const connections = new TicketingConnectionService(
		deps,
		ticketingRepos,
		defaultTeam,
		registry,
		secrets,
		{
			env,
			fetch: fetchImpl
		}
	);

	const container = {
		db,
		users,
		oidc,
		oidcName: config.oidc ? (config.oidc.name ?? 'SSO') : null,
		turnstile: config.turnstile,
		secrets,
		teams: new TeamService(deps, identityRepos, planning, projects, mailer, clock),
		oauth: new OAuthService(
			db,
			oauthRepo,
			(id) => users.viewerOf(id),
			secrets,
			clientMetadataFetch,
			clock
		),
		events: deps.events,
		attachments,
		projects,
		epics,
		tasks,
		comments,
		search: new TicketSearchService(planning),
		specs,
		questions: new QuestionService(deps, planningRepos),
		briefs,
		activity,
		inbox,
		boards: new BoardService(boardsRepos, planning),
		artifacts: new ArtifactService({ docs: new ArtifactDocRepository(db) }, planning),
		reminders: new ReminderService({ reminders: new ReminderRepository(db) }, planning),
		sessions: new SessionService(deps, agentsRepos, activity, planning),
		profile,
		presence,
		connections,
		teamTicketing: new TeamTicketingService(
			deps,
			ticketingRepos,
			(teamId, userId) => identityRepos.teams.roleOf(teamId, userId),
			registry
		),
		ticketPull: new TicketPullService(
			deps,
			ticketingRepos,
			planning,
			connections,
			{ tasks, epics, comments },
			clock
		),
		ticketing: new TicketSyncService(deps, ticketingRepos, planning, registry, connections, tasks, {
			env,
			fetch: fetchImpl,
			publicUrl: env.PM_PUBLIC_URL ?? null
		})
	};
	users.afterFirstUser = async (teamId) => {
		if (config.seedDemo) await asSystem(() => seedDemo(container, teamId), SEED_SOURCE);
	};
	return container;
}

export type Container = ReturnType<typeof createContainer>;
