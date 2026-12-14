import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isChallenge, verifyS256 } from './pkce.ts';

const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const challenge = createHash('sha256').update(verifier).digest('base64url');

describe('PKCE S256', () => {
	it('accepts the verifier of the challenge (RFC 7636 appendix B)', () => {
		expect(challenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
		expect(verifyS256(verifier, challenge)).toBe(true);
	});

	it.each([
		['a different verifier', 'x'.repeat(43)],
		['a verifier that is too short', 'short'],
		['a verifier with a forbidden character', `${verifier}!`],
		['the challenge itself', challenge],
		['an empty verifier', '']
	])('rejects %s', (_label, wrong) => {
		expect(verifyS256(wrong, challenge)).toBe(false);
	});

	it('only takes a 43 character base64url challenge', () => {
		expect(isChallenge(challenge)).toBe(true);
		expect(isChallenge('plain-text-verifier')).toBe(false);
		expect(isChallenge(`${challenge}=`)).toBe(false);
	});
});
