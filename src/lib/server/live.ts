import type { PresenceSnapshot } from '#lib/shared/domain/presence.ts';
import type { PullMessage, PullStatus } from '#lib/shared/domain/pull-status.ts';
import { EventBus } from './core/events.ts';

/** What survives a re-evaluation of runtime.ts: the relay bus and the means to retire the previous container. */
export interface LiveState {
	bus: EventBus;
	presence: Set<(snapshot: PresenceSnapshot, userId: string) => void>;
	pulls: Set<(message: PullMessage) => void>;
	memberships: Set<() => void>;
	dispose?: () => void;
}

interface Closable {
	events: EventBus;
	presence: {
		subscribe(listener: (snapshot: PresenceSnapshot, userId: string) => void): () => void;
	};
	teams: { subscribe(listener: () => void): () => void };
	ticketPull: {
		stop(): void;
		subscribe(listener: (projectId: string, status: PullStatus) => void): () => void;
	};
	db: { close(): void | Promise<void> };
}

const globals = globalThis as { __brieflineLiveBus?: LiveState };

/** The process-wide relay bus. Routes subscribe here, so they receive events of whichever container is current. */
export const liveState = (): LiveState =>
	(globals.__brieflineLiveBus ??= {
		bus: new EventBus(),
		presence: new Set(),
		pulls: new Set(),
		memberships: new Set()
	});

/**
 * Builds a container after retiring the previous one: its forwarder is removed and its database closed,
 * so a replaced container never emits twice or keeps a handle. The new container forwards to the relay bus.
 */
export function installContainer<T extends Closable>(state: LiveState, create: () => T): T {
	state.dispose?.();
	state.dispose = undefined;
	const container = create();
	const unsubscribe = container.events.subscribe((event) => state.bus.emit(event), {
		afterCommit: true
	});
	const unsubscribePresence = container.presence.subscribe((snapshot, userId) => {
		for (const listener of state.presence) listener(snapshot, userId);
	});
	const unsubscribePull = container.ticketPull.subscribe((projectId, status) => {
		for (const listener of state.pulls) listener({ projectId, status });
	});
	const unsubscribeTeams = container.teams.subscribe(() => {
		for (const listener of state.memberships) listener();
	});
	state.dispose = () => {
		unsubscribe();
		unsubscribeTeams();
		unsubscribePull();
		unsubscribePresence();
		container.ticketPull.stop();
		const failed = (error: unknown) =>
			console.error('[runtime] closing the replaced database failed', error);
		try {
			Promise.resolve(container.db.close()).catch(failed);
		} catch (error) {
			failed(error);
		}
	};
	return container;
}
