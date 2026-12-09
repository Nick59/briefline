export const WELCOME_PATH = '/welcome';
export const WELCOME_TEAM_PATH = '/welcome/team';

// An invited person must still reach the accept page without a team of their own.
const TEAM_EXEMPT_PREFIXES = [WELCOME_PATH, '/invite/'];

/**
 * Where a page request of a signed-in person goes before anything else: the register screen until
 * they have a profile, then the team step until they own a shared team. Only page loads ask, so
 * endpoints and form actions are never redirected.
 */
export function registerRedirect(url: URL, hasProfile: boolean, ownsTeam: boolean): string | null {
	const path = url.pathname;
	const next = encodeURIComponent(path + url.search);
	if (!hasProfile) return path === WELCOME_PATH ? null : `${WELCOME_PATH}?next=${next}`;
	if (ownsTeam || TEAM_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) return null;
	return `${WELCOME_TEAM_PATH}?next=${next}`;
}
