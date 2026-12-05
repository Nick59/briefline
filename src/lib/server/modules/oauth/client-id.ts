import { createHash } from 'node:crypto';
import type { SecretBox } from '../../crypto/secrets.ts';

export const UNAPPROVED_CLIENT_TTL_MS = 24 * 60 * 60_000;

// The prefix and the purpose inside the payload keep another sealed value (a cookie) from passing as a client id.
const PREFIX = 'bcl1.';
const PURPOSE = 'oauth_client';

export interface DynamicClient {
	name: string;
	redirectUris: string[];
}

export const sealClient = (box: SecretBox, client: DynamicClient, now: number): string =>
	PREFIX + box.encrypt(JSON.stringify({ p: PURPOSE, iat: now, ...client }));

/** The client a registration sealed, or undefined when the id is forged, of another purpose or older than 24 hours. */
export function unsealClient(
	box: SecretBox,
	clientId: string,
	now: number
): DynamicClient | undefined {
	if (!clientId.startsWith(PREFIX)) return undefined;
	try {
		const { p, iat, name, redirectUris } = JSON.parse(box.decrypt(clientId.slice(PREFIX.length)));
		const age = now - iat;
		const valid =
			p === PURPOSE &&
			typeof name === 'string' &&
			Array.isArray(redirectUris) &&
			age >= 0 &&
			age < UNAPPROVED_CLIENT_TTL_MS;
		return valid ? { name, redirectUris } : undefined;
	} catch {
		return undefined;
	}
}

/** A client_id that is an https URL with a path names a Client ID Metadata Document. */
export function isMetadataDocumentId(clientId: string): boolean {
	try {
		const url = new URL(clientId);
		return (
			url.protocol === 'https:' &&
			url.pathname !== '/' &&
			!url.hash &&
			!url.username &&
			!url.password
		);
	} catch {
		return false;
	}
}

/**
 * The primary key of an approved client. A document URL is its own key; a sealed id is hashed,
 * because it can be several kilobytes long and a b-tree key cannot.
 */
export const storedClientId = (clientId: string): string =>
	isMetadataDocumentId(clientId) ? clientId : createHash('sha256').update(clientId).digest('hex');
