import { describe, expect, it } from 'vitest';
import { registerRedirect } from './register-gate.ts';

const at = (path: string) => new URL(`http://x.test${path}`);

describe('registerRedirect', () => {
	it('sends a person without a profile to the register screen, keeping where they were going', () => {
		expect(registerRedirect(at('/projects/ABC?tab=1'), false, false)).toBe(
			'/welcome?next=%2Fprojects%2FABC%3Ftab%3D1'
		);
	});

	it('leaves the register screen itself alone', () => {
		expect(registerRedirect(at('/welcome?next=%2F'), false, false)).toBeNull();
	});

	it('sends a person with a profile and no owned shared team to the team step', () => {
		expect(registerRedirect(at('/projects/ABC?tab=1'), true, false)).toBe(
			'/welcome/team?next=%2Fprojects%2FABC%3Ftab%3D1'
		);
	});

	it('lets a person who owns a shared team through', () => {
		expect(registerRedirect(at('/projects/ABC'), true, true)).toBeNull();
	});

	it('leaves the team step, the register screen and the invite accept page alone', () => {
		for (const path of ['/welcome/team?next=%2F', '/welcome', '/invite/abc'])
			expect(registerRedirect(at(path), true, false)).toBeNull();
	});
});
