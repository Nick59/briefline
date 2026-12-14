import { describe, expect, it } from 'vitest';
import { testApp } from '../testing/app.ts';
import { UnauthenticatedError } from './errors.ts';
import { asSystem, currentViewer, runAs, viewerTeams, withoutViewer } from './viewer.ts';

describe('viewer scope', () => {
	it('fails closed: no viewer means no scoped query', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'AA', name: 'Alpha' }, 'test');
		await expect(withoutViewer(() => app.projects.list())).rejects.toThrow(UnauthenticatedError);
		await expect(withoutViewer(() => app.projects.get('AA'))).rejects.toThrow(UnauthenticatedError);
		expect(() => withoutViewer(() => viewerTeams())).toThrow(UnauthenticatedError);
	});

	it('lets system work see every team but gives it no user', async () => {
		const { app, as } = await testApp();
		const other = { userId: 'x', name: 'X', teamIds: ['no-such-team'] };
		await app.projects.create({ key: 'AA', name: 'Alpha' }, 'test');
		expect(await as(other, () => app.projects.list())).toEqual([]);
		expect(await asSystem(() => app.projects.list())).toHaveLength(1);
		expect(() => asSystem(() => currentViewer())).toThrow(UnauthenticatedError);
	});

	it('scopes to the nearest viewer', async () => {
		const { user } = await testApp();
		const inner = { userId: 'i', name: 'I', teamIds: [] };
		expect(runAs(inner, () => currentViewer())).toBe(inner);
		expect(currentViewer()).toBe(user);
	});
});
