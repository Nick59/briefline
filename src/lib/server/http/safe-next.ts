const BASE = 'http://briefline.invalid';

/** A post-login destination, accepted only when it stays on this site. */
export const safeNext = (value: unknown): string => {
	if (typeof value !== 'string' || !value.startsWith('/')) return '/';
	// Browsers strip tab and newline while parsing, so "/\t/evil.com" would become "//evil.com".
	// eslint-disable-next-line no-control-regex
	if (/[\u0000-\u001f\u007f\\]/.test(value)) return '/';
	try {
		const url = new URL(value, BASE);
		return url.origin === BASE && url.pathname.startsWith('/') && !url.pathname.startsWith('//')
			? value
			: '/';
	} catch {
		return '/';
	}
};
