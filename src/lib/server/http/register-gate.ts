export const WELCOME_PATH = '/welcome';

/**
 * Where a page request of a signed-in person goes before anything else: the register screen until
 * they have a profile. Only page loads ask, so endpoints and form actions are never redirected.
 */
export function registerRedirect(url: URL, hasProfile: boolean): string | null {
	if (hasProfile || url.pathname === WELCOME_PATH) return null;
	return `${WELCOME_PATH}?next=${encodeURIComponent(url.pathname + url.search)}`;
}
