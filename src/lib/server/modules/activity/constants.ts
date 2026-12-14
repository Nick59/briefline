/**
 * Excludes what the viewer did themselves, matched by user id so that two people with one display name,
 * or two users running the same agent name, never hide each other's work. Binds `:selfAgent` (null for a person).
 */
export const NOT_SELF = `NOT COALESCE(a.user_id = :viewerUserId AND (CASE WHEN :selfAgent::text IS NULL
		THEN position(':' in a.actor) = 0 ELSE a.actor = :selfAgent::text END), false)
	AND (:selfAgent::text IS NOT NULL OR a.source IS DISTINCT FROM 'seed')`;

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;
export const MAX_ACTIVITY_LIST_SIZE = 200;
