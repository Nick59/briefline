import { describe, expect, it } from 'vitest';
import { runAs } from '../../core/viewer.ts';
import { testApp } from '../../testing/app.ts';
import { escapeLike } from './service.ts';

async function seeded() {
	const { app } = await testApp();
	await app.projects.create({ key: 'shop', name: 'Shop' }, 't');
	await app.projects.create({ key: 'ops', name: 'Operations' }, 't');
	await app.epics.create(
		'SHOP',
		{
			title: 'Checkout',
			tasks: [
				{ title: 'Cart page' },
				{ title: 'Payment form', externalRef: { provider: 'plane', key: 'SOFT1-693', url: null } },
				{ title: 'Discount 100% off', externalRef: { provider: 'github', key: '#123', url: null } },
				{ title: 'Under_score' }
			]
		},
		't'
	);
	return app;
}

describe('find tickets', () => {
	it('resolves a task key case-insensitively and trimmed', async () => {
		const app = await seeded();
		const { teamSlug } = await app.projects.get('SHOP');
		const [hit] = await app.search.find('  shop-2 ');
		expect(hit).toMatchObject({
			kind: 'task',
			key: 'SHOP-2',
			exact: true,
			path: `/projects/${teamSlug}/SHOP/epics/SHOP-E1/tasks/SHOP-2`
		});
	});

	it('resolves an epic key and a project key', async () => {
		const app = await seeded();
		const { teamSlug } = await app.projects.get('SHOP');
		expect((await app.search.find('shop-e1'))[0]).toMatchObject({
			kind: 'epic',
			exact: true,
			path: `/projects/${teamSlug}/SHOP/epics/SHOP-E1`
		});
		expect((await app.search.find('Shop'))[0]).toMatchObject({
			kind: 'project',
			exact: true,
			path: `/projects/${teamSlug}/SHOP`
		});
	});

	it('returns exact matches from both visible teams when project keys repeat', async () => {
		const { app, user } = await testApp();
		const secondTeam = await app.teams.create('Second team');
		const viewer = { ...user, teamIds: [...user.teamIds, secondTeam.id] };

		await runAs(viewer, async () => {
			const slugs: string[] = [];
			for (const teamId of viewer.teamIds) {
				const project = await app.projects.create({ key: 'SHOP', name: 'Shop', teamId }, 't');
				slugs.push(project.teamSlug);
				await app.epics.create(project.id, { title: 'Checkout', tasks: [{ title: 'Cart' }] }, 't');
			}

			for (const key of ['SHOP', 'SHOP-E1', 'SHOP-1']) {
				const hits = (await app.search.find(key)).filter((hit) => hit.exact);
				expect(hits).toHaveLength(2);
				expect(new Set(hits.map((hit) => hit.teamSlug))).toEqual(new Set(slugs));
				expect(new Set(hits.map((hit) => hit.path)).size).toBe(2);
				expect(await app.search.find(`${slugs[1]}/${key}`)).toEqual([
					hits.find((hit) => hit.teamSlug === slugs[1])
				]);
			}
		});

		expect(await app.search.find('SHOP-1')).toHaveLength(1);
	});

	it('resolves a linked external key, with or without the hash', async () => {
		const app = await seeded();
		expect((await app.search.find('soft1-693'))[0]).toMatchObject({
			key: 'SHOP-2',
			externalKey: 'SOFT1-693',
			exact: true
		});
		expect((await app.search.find('#123'))[0]).toMatchObject({ key: 'SHOP-3', exact: true });
		expect((await app.search.find('123'))[0]).toMatchObject({ key: 'SHOP-3', exact: true });
	});

	it('searches titles and key prefixes, exact matches first', async () => {
		const app = await seeded();
		expect((await app.search.find('payment')).map((h) => h.key)).toEqual(['SHOP-2']);
		expect((await app.search.find('payment'))[0].exact).toBe(false);
		const keys = (await app.search.find('SHOP-1')).map((h) => h.key);
		expect(keys[0]).toBe('SHOP-1');
		expect(await app.search.find('nothing-here')).toEqual([]);
	});

	it('treats LIKE wildcards literally', async () => {
		const app = await seeded();
		expect(escapeLike('50%_\\')).toBe('50\\%\\_\\\\');
		expect(await app.search.find('%')).toEqual([expect.objectContaining({ key: 'SHOP-3' })]);
		expect(await app.search.find('_')).toEqual([expect.objectContaining({ key: 'SHOP-4' })]);
		expect(await app.search.find('c_rt')).toEqual([]);
	});

	it('limits the number of hits', async () => {
		const app = await seeded();
		expect(await app.search.find('SHOP-', 2)).toHaveLength(2);
		expect(await app.search.find('SHOP-')).toHaveLength(4);
	});
});
