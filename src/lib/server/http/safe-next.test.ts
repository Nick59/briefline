import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next.ts';

describe('safeNext', () => {
	it('keeps paths on this site', () => {
		expect(safeNext('/projects/AA?x=1')).toBe('/projects/AA?x=1');
		expect(safeNext('/ok?x=1')).toBe('/ok?x=1');
	});

	it.each([
		'//evil.com',
		'/\\evil.com',
		'/\t/evil.com',
		'/\n/evil.com',
		'/\r/evil.com',
		'https://evil.com',
		'javascript:alert(1)',
		'',
		null,
		42
	])('refuses %j', (value) => {
		expect(safeNext(value)).toBe('/');
	});
});
