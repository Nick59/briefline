import { expect, it, vi } from 'vitest';
import { readRecent, rememberRecent } from './recent.ts';

it('keeps same-key hits from different teams and ignores old unscoped links', () => {
	let stored = JSON.stringify([{ key: 'SHOP', path: '/projects/SHOP' }]);
	vi.stubGlobal('localStorage', {
		getItem: () => stored,
		setItem: (_key: string, value: string) => (stored = value)
	});
	try {
		const hit = (teamSlug: string) => ({
			kind: 'project' as const,
			id: teamSlug,
			key: 'SHOP',
			title: 'Shop',
			externalKey: null,
			projectKey: 'SHOP',
			teamSlug,
			epicKey: null,
			epicTitle: null,
			path: `/projects/${teamSlug}/SHOP`,
			exact: true
		});
		rememberRecent(hit('first'));
		rememberRecent(hit('second'));
		rememberRecent(hit('first'));
		expect(readRecent()).toEqual([hit('first'), hit('second')]);
	} finally {
		vi.unstubAllGlobals();
	}
});
