import { TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import type { ExternalRef, Project, SyncJob } from '#lib/shared/domain/types.ts';
import { httpUrlOrNull } from '#lib/shared/lib/http-url.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { requireEpic, type PlanningLookup } from '../planning/lookup.ts';
import { asSystem } from '../../core/viewer.ts';
import type { TaskService } from '../tasks/service.ts';
import type { TicketingConnectionService } from './connections.ts';
import type { TicketProviderInfo } from './provider.ts';
import type { TicketProviderRegistry } from './registry.ts';
import type { TicketingRepositories } from './repositories.ts';
import type { SyncJobFilter } from './repository.ts';
import type { SyncContext, TicketSyncOptions } from './sync-context.ts';
import { epicUpdate } from './sync-render.ts';
import { enqueue, onEvent } from './sync-triggers.ts';
import { processJob } from './sync-worker.ts';

export { SYNC_TRIGGERS } from './sync-triggers.ts';
export type { TicketSyncOptions } from './sync-context.ts';

/**
 * Pushes dashboard changes to the external ticket of an epic (and of a task when it has one).
 * Every push is recorded as a sync job, so failures are visible and can be retried.
 */
export class TicketSyncService {
	#inflight = new Set<Promise<unknown>>();
	/** Last push per ticket. Pushes to one ticket run in order so an older status never lands last. */
	#queues = new Map<string, Promise<unknown>>();

	readonly #ctx: SyncContext;

	constructor(
		deps: ServiceDeps,
		private readonly repos: TicketingRepositories,
		private readonly planning: PlanningLookup,
		private readonly registry: TicketProviderRegistry,
		connections: TicketingConnectionService,
		tasks: TaskService,
		options: TicketSyncOptions
	) {
		this.#ctx = {
			deps,
			repos,
			planning,
			registry,
			connections,
			tasks,
			options,
			background: (job) => this.#background(job)
		};
		// After commit: a push must find the committed rows, and never hold the emitter's transaction open.
		deps.events.subscribe((event) => onEvent(this.#ctx, event), { afterCommit: true });
	}

	providers(): TicketProviderInfo[] {
		return this.registry.list();
	}

	async ticketUrl(project: Project, ref: ExternalRef): Promise<string | null> {
		if (ref.url) return httpUrlOrNull(ref.url);
		const resolved =
			project.ticketing.provider === ref.provider ? await this.#settingsOf(project) : {};
		return httpUrlOrNull(this.registry.get(ref.provider)?.ticketUrl(ref, resolved));
	}

	async #settingsOf(project: Project): Promise<Record<string, string>> {
		const connectionId = project.ticketing.connectionId;
		const connection = connectionId ? await this.repos.connections.find(connectionId) : undefined;
		return { ...connection?.settings, ...project.ticketing.target };
	}

	async jobs(filter: SyncJobFilter): Promise<SyncJob[]> {
		return await this.repos.syncJobs.list(filter);
	}

	/** Pushes the current epic status now, even when automatic sync is off. */
	async syncEpic(epicIdOrKey: string, actor: string): Promise<SyncJob> {
		const epic = await requireEpic(this.planning, epicIdOrKey);
		if (!epic.externalRef) throw new InvalidInputError(`Epic ${epic.key} has no linked ticket`);
		const job = await enqueue(
			this.#ctx,
			epic,
			null,
			epic.externalRef,
			await epicUpdate(this.#ctx, epic, `Manual sync requested by ${actor}.`)
		);
		return await this.#background(job);
	}

	async retry(jobId: string): Promise<SyncJob> {
		const job = await this.repos.syncJobs.find(jobId);
		if (!job) throw new NotFoundError('Sync job', jobId);
		if (job.operation === 'pull_ticket')
			throw new InvalidInputError('Pull failures retry on the next pull');
		return await this.#background(job);
	}

	/** Resolves once every background push has finished. */
	async idle() {
		while (this.#inflight.size) await Promise.allSettled([...this.#inflight]);
	}

	#background(job: SyncJob): Promise<SyncJob> {
		const { ref } = job.payload as { ref: ExternalRef };
		const queueKey = `${job.projectId}:${ref.provider}:${ref.key}`;
		const previous = this.#queues.get(queueKey) ?? Promise.resolve();
		const promise = previous
			.catch(() => undefined)
			.then(() => asSystem(() => processJob(this.#ctx, job), TICKET_SYNC_SOURCE));
		this.#queues.set(queueKey, promise);
		this.#inflight.add(promise);
		const cleanup = () => {
			this.#inflight.delete(promise);
			if (this.#queues.get(queueKey) === promise) this.#queues.delete(queueKey);
		};
		void promise.then(cleanup, cleanup);
		return promise;
	}
}
