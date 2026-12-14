import { describe, expect, it } from 'vitest';
import { actorLabel, INTERNAL_LABEL } from './actors.ts';

describe('actorLabel', () => {
	it('shows Internal for a change that has no actor, and the actor otherwise', () => {
		expect(actorLabel(null)).toBe(INTERNAL_LABEL);
		expect(INTERNAL_LABEL).toBe('Internal');
		expect(actorLabel('briefline:agent')).toBe('briefline:agent');
	});
});
