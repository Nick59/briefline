import { describe, expect, it } from 'vitest';
import { presetTime, toLocalInput } from './presets.ts';

describe('presetTime', () => {
	const wednesday = new Date(2026, 11, 16, 14, 30);

	it('adds hours', () => {
		expect(presetTime('2h', wednesday).getTime()).toBe(wednesday.getTime() + 2 * 3600_000);
		expect(presetTime('6h', wednesday).getTime()).toBe(wednesday.getTime() + 6 * 3600_000);
	});

	it('picks tomorrow at 9:00 local, across a month end', () => {
		expect(presetTime('tomorrow', wednesday)).toEqual(new Date(2026, 11, 17, 9));
		expect(presetTime('tomorrow', new Date(2026, 11, 31, 23, 59))).toEqual(new Date(2027, 0, 1, 9));
	});

	it('picks the next Monday', () => {
		expect(presetTime('next-week', wednesday)).toEqual(new Date(2026, 11, 21, 9));
		expect(presetTime('next-week', new Date(2026, 11, 20, 22))).toEqual(new Date(2026, 11, 21, 9));
		expect(presetTime('next-week', new Date(2026, 11, 21, 8))).toEqual(new Date(2026, 11, 28, 9));
	});
});

describe('toLocalInput', () => {
	it('formats local time for datetime-local', () => {
		expect(toLocalInput(new Date(2026, 0, 5, 9, 7))).toBe('2026-01-05T09:07');
	});
});
