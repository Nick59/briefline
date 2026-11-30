/** A post-login destination, accepted only when it stays on this site. */
export const safeNext = (value: unknown): string =>
	typeof value === 'string' &&
	value.startsWith('/') &&
	!value.startsWith('//') &&
	!value.startsWith('/\\')
		? value
		: '/';
