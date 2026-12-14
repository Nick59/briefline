import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.ts';

const cheap = { N: 16, r: 1, p: 1 };

describe('password hashing', () => {
	it('verifies the right password and refuses a wrong one', async () => {
		const hash = await hashPassword('correct horse', cheap);
		expect(await verifyPassword('correct horse', hash)).toBe(true);
		expect(await verifyPassword('wrong horse', hash)).toBe(false);
	});

	it('keeps its parameters in the hash string and salts every hash', async () => {
		const [a, b] = [await hashPassword('same', cheap), await hashPassword('same', cheap)];
		expect(a).toMatch(/^scrypt\$16\$1\$1\$[^$]+\$[^$]+$/);
		expect(a).not.toBe(b);
	});

	it('hashes with the default parameters', async () => {
		const hash = await hashPassword('default cost');
		expect(hash.startsWith(`scrypt$${2 ** 15}$8$1$`)).toBe(true);
		expect(await verifyPassword('default cost', hash)).toBe(true);
	});

	it.each([
		['', 'an empty string'],
		['bcrypt$x', 'another scheme'],
		['scrypt$16$1$1$abc', 'a missing hash'],
		['scrypt$x$1$1$abc$def', 'a bad parameter'],
		['scrypt$16$1$1$%%%$%%%', 'garbage encodings']
	])('refuses %j (%s)', async (stored) => {
		expect(await verifyPassword('anything', stored)).toBe(false);
	});

	it('refuses a tampered hash', async () => {
		const hash = await hashPassword('secret', cheap);
		const tampered = hash.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
		expect(await verifyPassword('secret', tampered)).toBe(false);
	});
});
