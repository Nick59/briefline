import type { SyncJob } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningLookup } from '../planning/lookup.ts';
import type { TaskService } from '../tasks/service.ts';
import type { TicketingConnectionService } from './connections.ts';
import type { TicketProviderRegistry } from './registry.ts';
import type { TicketingRepositories } from './repositories.ts';

export interface TicketSyncOptions {
	env: Record<string, string | undefined>;
	fetch: typeof fetch;
	publicUrl: string | null;
}

export interface SyncContext {
	deps: ServiceDeps;
	repos: TicketingRepositories;
	planning: PlanningLookup;
	registry: TicketProviderRegistry;
	connections: TicketingConnectionService;
	tasks: TaskService;
	options: TicketSyncOptions;
	/** Runs a job on the service's per-ticket queue. */
	background(job: SyncJob): Promise<SyncJob>;
}
