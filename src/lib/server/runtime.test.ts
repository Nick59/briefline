import { describe, expect, it } from 'vitest';
import { app } from './runtime.ts';

describe('runtime', () => {
	it('refuses app() until startApp has finished', () => {
		expect(() => app()).toThrow(/not started/);
	});
});
