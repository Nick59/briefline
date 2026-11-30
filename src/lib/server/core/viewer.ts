import { AsyncLocalStorage } from 'node:async_hooks';
import { UnauthenticatedError } from './errors.ts';

export interface Viewer {
	userId: string;
	name: string;
	teamIds: string[];
}

type Scope = { viewer: Viewer } | { system: true; source?: string };

const globals = globalThis as { __brieflineViewer?: AsyncLocalStorage<Scope | null> };
const storage = (globals.__brieflineViewer ??= new AsyncLocalStorage<Scope | null>());

// Tests share one worker, so a viewer set from a helper outside the test's async context needs a fallback.
let fallback: Scope | null = null;
export const setFallbackViewer = (viewer: Viewer | 'system' | null) => {
	fallback = viewer === null ? null : viewer === 'system' ? { system: true } : { viewer };
};

const scope = (): Scope | null => {
	const store = storage.getStore();
	return store === undefined ? fallback : store;
};

export const runAs = <T>(viewer: Viewer, fn: () => T): T => storage.run({ viewer }, fn);

/**
 * Background work (the ticket pull timer, startup, seeding) that acts for no user and sees every team.
 * `source` names internal work that gets special treatment, such as `ticket-sync`; a user cannot claim it.
 */
export const asSystem = <T>(fn: () => T, source?: string): T =>
	storage.run({ system: true, source }, fn);

/** The internal job the current work runs for, set by `asSystem`; undefined for requests. */
export const systemSource = (): string | undefined => {
	const current = scope();
	return current && 'system' in current ? current.source : undefined;
};

/** The signed-in user's id, or null for system work. */
export const viewerUserId = (): string | null => {
	const current = scope();
	return current && 'viewer' in current ? current.viewer.userId : null;
};

/** Runs with no viewer at all, so scoped queries fail closed. */
export const withoutViewer = <T>(fn: () => T): T => storage.run(null, fn);

/** The person making the request. Throws for system work, which has no user. */
export function currentViewer(): Viewer {
	const current = scope();
	if (current && 'viewer' in current) return current.viewer;
	throw new UnauthenticatedError();
}

export const isSystem = (): boolean => {
	const current = scope();
	return current !== null && 'system' in current;
};

/** Teams the query may see; null for system work. Throws when nobody is signed in. */
export function viewerTeams(): string[] | null {
	const current = scope();
	if (!current) throw new UnauthenticatedError();
	return 'system' in current ? null : current.viewer.teamIds;
}

/**
 * SQL predicate for a team column. Queries that use it get `:viewerTeams` bound by the database
 * layer from the current viewer, so a query cannot run without one.
 */
export const inTeams = (column: string) =>
	`(:viewerTeams::text[] IS NULL OR ${column} = ANY(:viewerTeams::text[]))`;

export const projectVisible = (projectId: string) =>
	`EXISTS (SELECT 1 FROM projects vp WHERE vp.id = ${projectId} AND ${inTeams('vp.team_id')})`;

export const epicVisible = (epicId: string) =>
	`EXISTS (SELECT 1 FROM epics ve JOIN projects vp ON vp.id = ve.project_id
	         WHERE ve.id = ${epicId} AND ${inTeams('vp.team_id')})`;

export const taskVisible = (taskId: string) =>
	`EXISTS (SELECT 1 FROM tasks vt JOIN epics ve ON ve.id = vt.epic_id JOIN projects vp ON vp.id = ve.project_id
	         WHERE vt.id = ${taskId} AND ${inTeams('vp.team_id')})`;
