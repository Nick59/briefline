/** The URL when it is http or https, otherwise null: other schemes (javascript:, data:) must never become a link. */
export function httpUrlOrNull(url: string | null | undefined): string | null {
	return url && /^https?:\/\//i.test(url.trim()) ? url : null;
}
