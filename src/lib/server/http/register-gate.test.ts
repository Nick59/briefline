import { describe, expect, it } from 'vitest';
import { registerRedirect } from './register-gate.ts';

describe('registerRedirect', () => {
	it('sends a person without a profile to the register screen, keeping where they were going', () => {
		expect(registerRedirect(new URL('http://x.test/projects/ABC?tab=1'), false)).toBe(
			'/welcome?next=%2Fprojects%2FABC%3Ftab%3D1'
		);
	});

	it('leaves the register screen itself alone', () => {
		expect(registerRedirect(new URL('http://x.test/welcome?next=%2F'), false)).toBeNull();
	});

	it('lets a person with a profile through', () => {
		expect(registerRedirect(new URL('http://x.test/projects/ABC'), true)).toBeNull();
	});
});
