import { TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import type { PullStatus } from '#lib/shared/domain/pull-status.ts';
import type { Epic, ExternalRef, Project, SyncJob, Task } from '#lib/shared/domain/types.ts';
import type { PlanningLookup } from '../planning/lookup.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { ConflictError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { asSystem } from '../../core/viewer.ts';
import type { ResolvedConnection, TicketingConnectionService } from './connections.ts';
import { pullEpic, pullTask, type PullImportContext, type PullServices } from './pull-epic.ts';
import type { TicketingRepositories } from './repositories.ts';

const TICK_MS = 60_000;

type PullListener = (projectId: string, status: PullStatus) => void;

const idle = (): PullStatus => ({ running: false, lastPulledAt: null, updated: 0, error: null });

/** Reads linked tickets and writes their changes into Briefline; the ticket always wins. */
export class TicketPullService {
	#running = new Set<string>();
	#lastRun = new Map<string, number>();
	/** Last error per ticket, so an outage raises one event instead of one per pull. */
	#lastError = new Map<string, string>();
	#timer: ReturnType<typeof setInterval> | undefined;
	#status = new Map<string, PullStatus>();
	#listeners = new Set<PullListener>();
	#inFlight = new Set<Promise<void>>();
	readonly #imports: PullImportContext;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: Pick<
			TicketingRepositories,
			'syncJobs' | 'ticketComments' | 'descriptionHashes'
		>,
		private readonly planning: PlanningLookup,
		private readonly connections: TicketingConnectionService,
		private readonly services: PullServices,
		private readonly clock: () => number
	) {
		this.#imports = { repos, services };
	}

	/** `onTick` rides on the same timer for housekeeping that has nothing to do with tickets. */
	start(onTick?: () => Promise<void>) {
		this.stop();
		this.#timer = setInterval(() => {
			void this.tick();
			void onTick?.().catch((error) => console.error('[timer] housekeeping failed', error));
		}, TICK_MS);
		this.#timer.unref?.();
	}

	stop() {
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = undefined;
	}

	async tick() {
		await asSystem(() => this.#tick());
	}

	async #tick() {
		const projects = await this.planning.listProjects();
		const dueTeams: string[] = [];
		for (const { teamId, ticketing } of projects) {
			const { autoPull, pullMinutes, connectionId } = ticketing;
			if (!autoPull || !connectionId || dueTeams.includes(teamId)) continue;
			const last = this.#lastRun.get(teamId);
			if (last === undefined || this.clock() - last >= pullMinutes * 60_000) dueTeams.push(teamId);
		}
		for (const teamId of dueTeams) this.#lastRun.set(teamId, this.clock());
		await Promise.allSettled(
			projects.filter((p) => dueTeams.includes(p.teamId)).map((p) => this.pullProject(p.id))
		);
	}

	async status(projectId: string): Promise<PullStatus> {
		const project = await this.planning.findProject(projectId);
		return { ...((project && this.#status.get(project.id)) ?? idle()) };
	}

	/** Whether the project has a connection whose provider can pull tickets. */
	async canPull(projectId: string): Promise<boolean> {
		const project = await this.planning.findProject(projectId);
		return Boolean(project && (await this.connections.forProject(project))?.provider.fetchTicket);
	}

	/** Receives every start and end of a pull. Status changes are not domain events, so they never reach the activity log. */
	subscribe(listener: PullListener): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** Resolves when every pull that is running now has ended. */
	async idle() {
		await Promise.allSettled([...this.#inFlight]);
	}

	async pullProject(projectId: string) {
		const project = await this.planning.findProject(projectId);
		if (project?.ticketing.autoPull) await this.#pull(project);
	}

	/** Starts a pull at once, even when autoPull is off or the interval has not passed, and returns without waiting for it. */
	async pullNow(projectId: string): Promise<PullStatus> {
		const project = await this.planning.findProject(projectId);
		if (!project) throw new NotFoundError('Project', projectId);
		if (!(await this.canPull(project.id)))
			throw new ConflictError('This project has no ticketing connection that supports pulling.');
		if (!this.#running.has(project.id)) {
			const run = this.#pull(project).finally(() => this.#inFlight.delete(run));
			this.#inFlight.add(run);
		}
		return await this.status(project.id);
	}

	async #pull(project: Project) {
		await asSystem(() => this.#runPull(project), TICKET_SYNC_SOURCE);
	}

	async #runPull(project: Project) {
		if (this.#running.has(project.id)) return;
		this.#running.add(project.id);
		const previous = await this.status(project.id);
		this.#publish(project.id, { ...previous, running: true });
		const failures: string[] = [];
		let updated = 0;
		let error: string | null = null;
		let pulled = false;
		try {
			const resolved = await this.connections.forProject(project);
			if (resolved?.provider.fetchTicket) {
				pulled = true;
				for (const epic of await this.planning.listEpicsByProject(project.id)) {
					const epicRef = epic.externalRef;
					if (hasOwnRef(epicRef, resolved))
						updated += await this.#guarded(project, epic, null, epicRef, failures, () =>
							pullEpic(this.#imports, resolved, epicRef, epic)
						);
					for (const task of await this.planning.listTasksByEpic(epic.id)) {
						const taskRef = task.externalRef;
						if (hasOwnRef(taskRef, resolved))
							updated += await this.#guarded(project, epic, task, taskRef, failures, () =>
								pullTask(this.#imports, project, resolved, taskRef, task)
							);
					}
				}
			}
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause);
		} finally {
			this.#running.delete(project.id);
			if (failures.length)
				error ??= `${failures.length} ${failures.length === 1 ? 'ticket' : 'tickets'} failed: ${failures[0]}`;
			this.#publish(
				project.id,
				pulled || error
					? { running: false, lastPulledAt: new Date(this.clock()).toISOString(), updated, error }
					: { ...previous, running: false }
			);
		}
	}

	#publish(projectId: string, status: PullStatus) {
		this.#status.set(projectId, status);
		for (const listener of this.#listeners) listener(projectId, { ...status });
	}

	async #guarded(
		project: Project,
		epic: Epic,
		task: Task | null,
		ref: ExternalRef,
		failures: string[],
		run: () => Promise<number>
	): Promise<number> {
		const id = `${project.id}:${ref.provider}:${ref.key}`;
		try {
			const changed = await run();
			this.#lastError.delete(id);
			return changed;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			failures.push(message);
			const timestamp = now();
			const job: SyncJob = {
				id: newId(),
				projectId: project.id,
				epicId: epic.id,
				taskId: task?.id ?? null,
				provider: ref.provider,
				operation: 'pull_ticket',
				payload: { ref },
				status: 'failed',
				attempts: 1,
				lastError: message,
				message: null,
				createdAt: timestamp,
				updatedAt: timestamp
			};
			await this.repos.syncJobs.insert(job);
			if (this.#lastError.get(id) === message) return 0;
			this.#lastError.set(id, message);
			await this.deps.events.emit({
				type: 'ticket.sync_failed',
				projectId: project.id,
				epicId: epic.id,
				taskId: task?.id ?? null,
				actor: null,
				data: { provider: ref.provider, key: ref.key, error: message }
			});
			return 0;
		}
	}
}

function hasOwnRef(ref: ExternalRef | null, resolved: ResolvedConnection): ref is ExternalRef {
	return Boolean(ref?.key.trim()) && ref!.provider === resolved.provider.id;
}
