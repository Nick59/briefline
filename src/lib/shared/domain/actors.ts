/** Actors that actorFrom falls back to; they say nothing about who is calling. */
export const ANONYMOUS_ACTORS: ReadonlySet<string> = new Set(['api', 'mcp']);

/**
 * Internal jobs. They are recognised by the execution context (`asSystem(fn, source)`) and stored as a
 * `source` beside a null actor, never as an actor name. The names stay reserved so no user can look like one.
 */
export const TICKET_SYNC_SOURCE = 'ticket-sync';
export const SEED_SOURCE = 'seed';
export const INTERNAL_SOURCES: ReadonlySet<string> = new Set([TICKET_SYNC_SOURCE, SEED_SOURCE]);

import type { Author } from './types.ts';

/** What the interface shows for a change made by an internal job. */
export const INTERNAL_LABEL = 'Internal';

/** Who to show for an author: the agent label, else the user's current name, else Internal. */
export const authorLabel = (author: Author | null) =>
	author?.agent ?? author?.user?.name ?? (author?.source ? INTERNAL_LABEL : 'Unknown');

/** Who to show for a change: its actor, or "Internal" when an internal job made it. */
export const actorLabel = (actor: string | null) => actor ?? INTERNAL_LABEL;

/** Agents are always `repo:name`; a person's actor is the user's name, which cannot contain a colon. */
export const isHumanActor = (actor: string) => !actor.includes(':') && !ANONYMOUS_ACTORS.has(actor);

export const ACTIVITY_WHO = ['all', 'people', 'agents'] as const;
export type ActivityWho = (typeof ACTIVITY_WHO)[number];
