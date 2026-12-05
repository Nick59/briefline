import type { SecretSource } from '#lib/shared/domain/types.ts';
import { SecretError, type SecretBox } from '../../crypto/secrets.ts';
import { InvalidInputError } from '../../core/errors.ts';
import type { StoredConnection } from './connection-repository.ts';
import { validateHeaders, type HeaderEntry } from './headers.ts';
import { TicketProviderError, type TicketProvider } from './provider.ts';

export function readSecret(
	secrets: SecretBox,
	connection: StoredConnection
): { value: string | null; source: SecretSource } {
	if (connection.secretCiphertext && secrets.available) {
		try {
			return { value: secrets.decrypt(connection.secretCiphertext), source: 'stored' };
		} catch (error) {
			throw new TicketProviderError(error instanceof Error ? error.message : String(error));
		}
	}
	return { value: null, source: 'none' };
}

export function storedHeaders(secrets: SecretBox, connection: StoredConnection): HeaderEntry[] {
	if (!connection.headersCiphertext) return [];
	try {
		return JSON.parse(secrets.decrypt(connection.headersCiphertext)) as HeaderEntry[];
	} catch (error) {
		throw new TicketProviderError(error instanceof Error ? error.message : String(error));
	}
}

/** True when a stored ciphertext is present but cannot be decrypted, for lack of a key or with a different one. */
export function isUnreadable(secrets: SecretBox, ciphertext: string | null): boolean {
	if (!ciphertext) return false;
	if (!secrets.available) return true;
	try {
		secrets.decrypt(ciphertext);
		return false;
	} catch {
		return true;
	}
}

/** The stored headers, or null when they exist but cannot be read. */
export function readHeaders(
	secrets: SecretBox,
	connection: StoredConnection
): HeaderEntry[] | null {
	if (!connection.headersCiphertext) return [];
	try {
		return storedHeaders(secrets, connection);
	} catch {
		return null;
	}
}

export function encryptSecret(secrets: SecretBox, secret: string): string {
	try {
		return secrets.encrypt(secret);
	} catch (error) {
		if (error instanceof SecretError) throw new InvalidInputError(error.message);
		throw error;
	}
}

/** An entry without a value keeps the stored value of the header with the same name; null means the stored list is unreadable. */
export function encryptHeaders(
	secrets: SecretBox,
	provider: TicketProvider,
	input: { name: string; value?: string }[],
	stored: HeaderEntry[] | null
): string | null {
	const entries = validateHeaders(
		input.map(({ name, value }) => ({ name, value: value ?? '' })),
		provider.reservedHeaders
	).map((entry) => {
		if (entry.value) return entry;
		if (!stored)
			throw new InvalidInputError(`${entry.name} needs a value, the saved one can't be read`);
		const kept = stored.find((s) => s.name.toLowerCase() === entry.name.toLowerCase());
		if (!kept) throw new InvalidInputError(`Header '${entry.name}' needs a value`);
		return { name: entry.name, value: kept.value };
	});
	return entries.length ? encryptSecret(secrets, JSON.stringify(entries)) : null;
}
