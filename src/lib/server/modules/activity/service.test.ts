import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';

async function seeded() {
	const { app } = await testApp();
	await app.projects.create({ key: 'shop', name: 'Shop' }, 't');
	await app.epics.create(
		'SHOP',
		{
			title: 'Checkout',
			externalRef: { provider: 'plane', key: 'SOFT1-E', url: 'https://plane.test/e' },
			tasks: [
				{
					title: 'Linked',
					externalRef: { provider: 'plane', key: 'SOFT1-693', url: 'https://plane.test/693' }
				},
				{ title: 'Plain' }
			]
		},
		't'
	);
	await app.epics.approveSpecs('SHOP-E1', 'dashboard');
	return app;
}

describe('activity list', () => {
	it('returns the linked ticket and rewrites messages with its key', async () => {
		const app = await seeded();
		await app.tasks.setStage('SHOP-1', { stage: 'dev', status: 'in_progress' }, 't');
		const items = (await app.activity.forTask('SHOP-1')).items;
		expect(items[0].ticket).toEqual({
			provider: 'plane',
			key: 'SOFT1-693',
			url: 'https://plane.test/693'
		});
		expect(items[0].message).toContain('SOFT1-693');
		expect(items[0].message).not.toContain('SHOP-1 ');
	});

	it('keeps the internal key for unlinked tasks and uses the epic ref for epic events', async () => {
		const app = await seeded();
		await app.tasks.update('SHOP-2', { title: 'Plainer' }, 't');
		const items = (await app.activity.forProject('SHOP')).items;
		const plain = items.find((i) => i.action === 'task.updated')!;
		expect(plain.ticket).toBeUndefined();
		expect(plain.message).toContain('SHOP-2');
		const epic = items.find((i) => i.action === 'epic.created')!;
		expect(epic.ticket?.key).toBe('SOFT1-E');
		expect(epic.message).toContain('SOFT1-E');
		expect(epic.message).not.toContain('SHOP-E1');
	});

	it('keeps the message after the task is deleted', async () => {
		const app = await seeded();
		await app.tasks.delete('SHOP-1', 't');
		const deleted = (await app.activity.forProject('SHOP')).items.find(
			(i) => i.action === 'task.deleted'
		)!;
		expect(deleted.ticket).toBeUndefined();
		expect(deleted.message).toContain('SHOP-1');
	});

	it('resolves the keys of what moved, and drops the task key once it is deleted', async () => {
		const app = await seeded();
		const { key: epicKey } = await app.epics.get('SHOP-E1');
		const { teamSlug } = await app.projects.get('SHOP');
		await app.tasks.setStage('SHOP-1', { stage: 'dev', status: 'in_progress' }, 't');
		expect((await app.activity.forTask('SHOP-1')).items[0].target).toEqual({
			projectKey: 'SHOP',
			teamSlug,
			epicKey,
			taskKey: 'SHOP-1'
		});

		await app.tasks.delete('SHOP-1', 't');
		const targets = (await app.activity.forEpic(epicKey)).items.map((i) => i.target);
		expect(targets.length).toBeGreaterThan(0);
		expect(targets.every((t) => t?.epicKey === epicKey && t.taskKey !== 'SHOP-1')).toBe(true);
		expect((await app.activity.forEpic(epicKey)).items[0].target).toEqual({
			projectKey: 'SHOP',
			teamSlug,
			epicKey,
			taskKey: null
		});
	});
});
