import { createHash, timingSafeEqual } from 'node:crypto';

// RFC 7636 section 4.1 and 4.2: 43-128 unreserved characters, and a 43-character base64url SHA-256.
const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

export const isChallenge = (value: string) => CHALLENGE.test(value);

export function verifyS256(verifier: string, challenge: string): boolean {
	if (!VERIFIER.test(verifier)) return false;
	const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
	const expected = Buffer.from(challenge);
	return computed.length === expected.length && timingSafeEqual(computed, expected);
}
