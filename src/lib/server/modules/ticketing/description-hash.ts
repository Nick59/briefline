import { createHash } from 'node:crypto';

/** Hash of a ticket description as the remote returns it; line endings and edge whitespace do not count. */
export function hashDescription(text: string | null | undefined): string {
	const normalized = (text ?? '').replace(/\r\n?/g, '\n').trim();
	return createHash('sha256').update(normalized).digest('hex');
}
