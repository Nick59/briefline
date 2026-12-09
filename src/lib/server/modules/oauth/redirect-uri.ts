const LOOPBACK = new Set(['127.0.0.1', '[::1]', 'localhost']);

function parse(value: string): URL | null {
	if (value.length > 2000 || value.includes('*')) return null;
	try {
		return new URL(value);
	} catch {
		return null;
	}
}

/** The reason a redirect URI cannot be registered, or null. https, or http on a loopback host (RFC 8252). */
export function redirectUriProblem(value: string): string | null {
	const url = parse(value);
	if (!url) return 'is not a valid absolute URL';
	if (url.hash || value.includes('#')) return 'must not contain a fragment';
	if (url.username || url.password) return 'must not contain credentials';
	if (url.protocol === 'https:') return null;
	if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return null;
	return 'must use https, or http on localhost, 127.0.0.1 or [::1]';
}

export const isLoopback = (value: string) => LOOPBACK.has(parse(value)?.hostname ?? '');

/** Exact match; a loopback http URI may differ in port only, because native apps pick a free one (RFC 8252 section 7.3). */
export function redirectUriMatches(registered: string[], requested: string): boolean {
	const wanted = parse(requested);
	if (!wanted || redirectUriProblem(requested)) return false;
	return registered.some((entry) => {
		if (entry === requested) return true;
		const url = parse(entry);
		return (
			url?.protocol === 'http:' &&
			wanted.protocol === 'http:' &&
			LOOPBACK.has(url.hostname) &&
			url.hostname === wanted.hostname &&
			url.pathname === wanted.pathname &&
			url.search === wanted.search
		);
	});
}
