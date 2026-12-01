import type { Author } from '#lib/shared/domain/types.ts';
import { currentViewer, systemSource, viewerUserId } from './viewer.ts';

const camel = (snake: string) => snake.replace(/_(\w)/g, (_, c: string) => c.toUpperCase());

/** Selects the linked user's current name, so a rename shows on old content. Works under FOR UPDATE, unlike a join. */
export const authorName = (prefix: string) =>
	`(SELECT name FROM users WHERE id = ${prefix}_user_id) AS ${prefix}_name`;

/** Reads the `<prefix>_user_id`, `_agent` and optional `_source` columns; null when nobody is set. */
export function toAuthor(row: object, prefix: string): Author | null {
	const get = (suffix: string) =>
		(row as Record<string, unknown>)[`${prefix}_${suffix}`] as string | null;
	const userId = get('user_id');
	const agent = get('agent');
	const source = get('source') ?? null;
	if (!userId && !agent && !source) return null;
	return { user: userId ? { userId, name: get('name') ?? '' } : null, agent, source };
}

/** SQL parameters `<prefix>UserId`, `<prefix>Agent` and `<prefix>Source` for an author. */
export function authorParams(prefix: string, author: Author | null) {
	const key = camel(prefix);
	return {
		[`${key}UserId`]: author?.user?.userId ?? null,
		[`${key}Agent`]: author?.agent ?? null,
		[`${key}Source`]: author?.source ?? null
	};
}

/**
 * Who a change is by, read from the execution context: the signed-in user, the agent label when an
 * agent acts for that user, or the internal source. Rights compare `user.userId`; names only display.
 */
export function currentAuthor(actor: string | null): Author {
	const userId = viewerUserId();
	return {
		user: userId ? { userId, name: currentViewer().name } : null,
		agent: actor?.includes(':') ? actor : null,
		source: systemSource() ?? null
	};
}
