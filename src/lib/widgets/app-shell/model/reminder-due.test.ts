import { describe, expect, it } from 'vitest';
import type { TaskReminder } from '#lib/shared/domain/types.ts';
import { MAX_DELAY_MS, isDue, newlyDue, nextDelay } from './reminder-due.ts';

const NOW = Date.parse('2026-12-16T10:00:00Z');
const at = (ms: number): TaskReminder => ({
	taskId: String(ms),
	remindAt: new Date(NOW + ms).toISOString(),
	task: { key: 'AA-1', title: 'One', epicKey: 'AA-E1', projectKey: 'AA', teamSlug: 'team' }
});

describe('nextDelay', () => {
	it('is null without a future reminder', () => {
		expect(nextDelay([], NOW)).toBeNull();
		expect(nextDelay([at(-5000), at(0)], NOW)).toBeNull();
	});

	it('picks the nearest future reminder', () => {
		expect(nextDelay([at(90_000), at(-1000), at(30_000)], NOW)).toBe(30_000);
	});

	it('caps long delays', () => {
		expect(nextDelay([at(5 * MAX_DELAY_MS)], NOW)).toBe(MAX_DELAY_MS);
	});
});

describe('newlyDue', () => {
	it('returns reminders crossed between two ticks, end inclusive', () => {
		const list = [at(-9000), at(-500), at(0), at(500)];
		expect(newlyDue(NOW - 1000, NOW, list).map((r) => r.taskId)).toEqual(['-500', '0']);
	});
});

describe('isDue', () => {
	it('is true at the due time', () => {
		expect(isDue(at(0), NOW)).toBe(true);
		expect(isDue(at(1), NOW)).toBe(false);
	});
});
