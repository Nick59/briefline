/** Actors that actorFrom falls back to; they say nothing about who is calling. */
export const ANONYMOUS_ACTORS: ReadonlySet<string> = new Set(['api', 'mcp']);

/** The actor of entries written by the ticket sync. Its privileges come from the system context (`asSystem`), never from this name. */
export const TICKET_SYNC_ACTOR = 'ticket-sync';

/** Names of internal actors: a user cannot take them, so they never pass for a person. */
export const INTERNAL_ACTORS: ReadonlySet<string> = new Set([
	TICKET_SYNC_ACTOR,
	'seed',
	'dashboard'
]);

/** Agents are always `repo:name`; a person's actor is the user's name, which cannot contain a colon. */
export const isHumanActor = (actor: string) => !actor.includes(':') && !ANONYMOUS_ACTORS.has(actor);

export const ACTIVITY_WHO = ['all', 'people', 'agents'] as const;
export type ActivityWho = (typeof ACTIVITY_WHO)[number];
