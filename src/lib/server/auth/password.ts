import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export interface ScryptParams {
	N: number;
	r: number;
	p: number;
}

export const DEFAULT_SCRYPT: ScryptParams = { N: 2 ** 15, r: 8, p: 1 };

const KEY_BYTES = 32;

const derive = (password: string, salt: Buffer, { N, r, p }: ScryptParams) =>
	new Promise<Buffer>((resolve, reject) =>
		// Node refuses N * r work above its default memory cap, which N=2^15, r=8 sits exactly on.
		scrypt(password, salt, KEY_BYTES, { N, r, p, maxmem: 256 * N * r }, (error, key) =>
			error ? reject(error) : resolve(key)
		)
	);

/** `scrypt$N$r$p$salt$hash`: the parameters travel with the hash, so they can be raised later. */
export async function hashPassword(
	password: string,
	params: ScryptParams = DEFAULT_SCRYPT
): Promise<string> {
	const salt = randomBytes(16);
	const key = await derive(password, salt, params);
	return `scrypt$${params.N}$${params.r}$${params.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [scheme, n, r, p, salt, hash] = stored.split('$');
	if (scheme !== 'scrypt' || !salt || !hash) return false;
	const params = { N: Number(n), r: Number(r), p: Number(p) };
	if (![params.N, params.r, params.p].every(Number.isSafeInteger)) return false;
	try {
		const expected = Buffer.from(hash, 'base64');
		const actual = await derive(password, Buffer.from(salt, 'base64'), params);
		return actual.length === expected.length && timingSafeEqual(actual, expected);
	} catch {
		return false;
	}
}
