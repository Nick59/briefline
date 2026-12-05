import { describe, expect, it } from 'vitest';
import { externalRefSchema } from '../domain/schemas.ts';
import { httpUrlOrNull } from './http-url.ts';

describe('httpUrlOrNull', () => {
	it('keeps http and https, drops everything else', () => {
		expect(httpUrlOrNull('https://t.test/a')).toBe('https://t.test/a');
		expect(httpUrlOrNull('HTTP://t.test/a')).toBe('HTTP://t.test/a');
		for (const url of [
			'javascript:alert(1)',
			'data:text/html,x',
			'ftp://t.test',
			'',
			null,
			undefined
		])
			expect(httpUrlOrNull(url)).toBeNull();
	});
});

describe('externalRefSchema url', () => {
	const parse = (url: string) => externalRefSchema.safeParse({ provider: 'p', key: 'K-1', url });

	it('accepts http and https only', () => {
		expect(parse('https://t.test/K-1').success).toBe(true);
		expect(parse('http://t.test/K-1').success).toBe(true);
		expect(parse('javascript:alert(1)').success).toBe(false);
		expect(parse('data:text/html,x').success).toBe(false);
	});
});
