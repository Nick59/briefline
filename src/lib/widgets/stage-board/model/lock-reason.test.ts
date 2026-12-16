import { describe, expect, it } from 'vitest';
import { lockReason } from './lock-reason.ts';

const epic = { specsRequired: false, specsApprovedAt: null, openQuestions: 0 };

describe('lockReason', () => {
	it('is null when nothing blocks the epic', () => {
		expect(lockReason(epic)).toBeNull();
	});
	it('names unapproved specs first', () => {
		expect(lockReason({ ...epic, specsRequired: true, openQuestions: 2 })).toBe(
			'Specs not approved'
		);
	});
	it('names open threads once specs are approved', () => {
		expect(
			lockReason({ ...epic, specsRequired: true, specsApprovedAt: '2026-12-16', openQuestions: 1 })
		).toBe('Open threads to resolve');
	});
});
