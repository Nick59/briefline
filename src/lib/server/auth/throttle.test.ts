import { describe, expect, it } from 'vitest';
import { LoginThrottle } from './throttle.ts';

describe('LoginThrottle', () => {
	it('blocks a key after five attempts inside the window and forgives it afterwards', () => {
		const time = { now: 0 };
		const throttle = new LoginThrottle(() => time.now);
		for (let i = 0; i < 4; i++) throttle.record('ip|a');
		expect(throttle.blocked('ip|a')).toBe(false);
		throttle.record('ip|a');
		expect(throttle.blocked('ip|a')).toBe(true);
		expect(throttle.blocked('ip|b')).toBe(false);
		time.now += 15 * 60_000 + 1;
		expect(throttle.blocked('ip|a')).toBe(false);
	});

	it('resets a key', () => {
		const throttle = new LoginThrottle(() => 0, 1);
		throttle.record('k');
		expect(throttle.blocked('k')).toBe(true);
		throttle.reset('k');
		expect(throttle.blocked('k')).toBe(false);
	});

	it('purge forgets keys whose attempts have all expired and keeps live ones', () => {
		const time = { now: 0 };
		const throttle = new LoginThrottle(() => time.now, 1);
		throttle.record('old');
		time.now += 10 * 60_000;
		throttle.record('fresh');
		time.now += 6 * 60_000;
		throttle.purge();
		expect(throttle.size).toBe(1);
		expect(throttle.blocked('fresh')).toBe(true);
		time.now += 15 * 60_000;
		throttle.purge();
		expect(throttle.size).toBe(0);
	});
});
