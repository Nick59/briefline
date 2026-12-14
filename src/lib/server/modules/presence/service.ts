import { ANONYMOUS_ACTORS, isHumanActor } from '#lib/shared/domain/actors.ts';
import { PRESENCE_THROTTLE_MS } from '#lib/shared/domain/constants.ts';
import {
	presenceStatus,
	type AgentPresence,
	type PresenceSnapshot,
	type PresenceTransport
} from '#lib/shared/domain/presence.ts';
import { currentViewer, isSystem } from '../../core/viewer.ts';
import type { PresenceRepository } from './repository.ts';

const key = (userId: string, actor: string) => `${userId}\0${actor}`;

type Listener = (snapshot: PresenceSnapshot, userId: string) => void;

interface Seen {
	userId: string;
	actor: string;
	seenAt: number;
	transport: PresenceTransport;
	persistedAt: number | null;
	announcedAt: number | null;
}

export interface PresenceOptions {
	clock?: () => number;
}

/** Tracks when each agent last made a request. The latest time lives in memory; the database and the listeners are told at most once per throttle window. */
export class PresenceService {
	readonly #seen = new Map<string, Seen>();
	readonly #listeners = new Set<Listener>();
	readonly #clock: () => number;

	constructor(
		private readonly repo: PresenceRepository,
		{ clock = Date.now }: PresenceOptions = {}
	) {
		this.#clock = clock;
	}

	/** Restores the last seen times saved before a restart. */
	async load(): Promise<void> {
		for (const entry of await this.repo.list()) {
			const seenAt = Date.parse(entry.lastSeenAt);
			this.#seen.set(key(entry.userId, entry.actor), {
				userId: entry.userId,
				actor: entry.actor,
				seenAt,
				transport: entry.transport,
				persistedAt: seenAt,
				announcedAt: null
			});
		}
	}

	/** Records a request by `actor` for the current user. Returns false when the actor is not an agent. */
	async touch(actor: string, transport: PresenceTransport): Promise<boolean> {
		if (isSystem() || ANONYMOUS_ACTORS.has(actor) || isHumanActor(actor)) return false;
		const { userId } = currentViewer();
		const at = this.#clock();
		const previous = this.#seen.get(key(userId, actor));
		const wasOnline = previous !== undefined && presenceStatus(previous.seenAt, at) === 'online';
		const entry: Seen = {
			userId,
			actor,
			seenAt: at,
			transport,
			persistedAt: previous?.persistedAt ?? null,
			announcedAt: previous?.announcedAt ?? null
		};
		this.#seen.set(key(userId, actor), entry);

		if (entry.persistedAt === null || at - entry.persistedAt >= PRESENCE_THROTTLE_MS) {
			await this.repo.save(userId, {
				actor,
				lastSeenAt: new Date(at).toISOString(),
				transport
			});
			entry.persistedAt = at;
		}
		if (
			!wasOnline ||
			entry.announcedAt === null ||
			at - entry.announcedAt >= PRESENCE_THROTTLE_MS
		) {
			entry.announcedAt = at;
			const snapshot = this.snapshot(userId);
			for (const listener of this.#listeners) {
				try {
					listener(snapshot, userId);
				} catch (error) {
					console.error('[presence] listener failed', error);
				}
			}
		}
		return true;
	}

	/** The user's agents, most recently seen first. */
	list(userId = currentViewer().userId): AgentPresence[] {
		return [...this.#seen.values()]
			.filter((s) => s.userId === userId)
			.map((s) => ({
				actor: s.actor,
				lastSeenAt: new Date(s.seenAt).toISOString(),
				transport: s.transport
			}))
			.sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt) || a.actor.localeCompare(b.actor));
	}

	withStatus(userId = currentViewer().userId) {
		const at = this.#clock();
		return this.list(userId).map((agent) => ({
			...agent,
			status: presenceStatus(agent.lastSeenAt, at)
		}));
	}

	snapshot(userId = currentViewer().userId): PresenceSnapshot {
		return { serverTime: new Date(this.#clock()).toISOString(), agents: this.list(userId) };
	}

	subscribe(listener: Listener): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}
}
