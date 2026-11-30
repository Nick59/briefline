/** Actors that actorFrom falls back to; they say nothing about who is calling. */
export const ANONYMOUS_ACTORS: ReadonlySet<string> = new Set(['api', 'mcp']);

/** Agents are always `repo:name`; a person's actor is the user's name, which cannot contain a colon. */
export const isHumanActor = (actor: string) => !actor.includes(':') && !ANONYMOUS_ACTORS.has(actor);

export const ACTIVITY_WHO = ['all', 'people', 'agents'] as const;
export type ActivityWho = (typeof ACTIVITY_WHO)[number];
