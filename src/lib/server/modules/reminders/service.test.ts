import { describe, expect, it } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations/index.ts';
import { runAs } from '../../core/viewer.ts';
import { newTeammate, newUser, testApp } from '../../testing/app.ts';

const inHours = (hours: number) => new Date(Date.now() + hours * 36e5).toISOString();

async function setup() {
	const ctx = await testApp();
	const { app, user: ada } = ctx;
	const bob = await newUser(app, 'Bob');
	await app.projects.create({ key: 'AA', name: 'Alpha' }, 'seed');
	await app.epics.create('AA', { title: 'Epic', tasks: [{ title: 'One' }] }, 'seed');
	return { ...ctx, ada, bob };
}

describe('reminders', () => {
	it('sets, replaces and clears one reminder per task', async () => {
		const { app } = await setup();
		const first = inHours(2);
		const second = inHours(5);
		expect(await app.reminders.set('AA-1', { remindAt: first })).toMatchObject({
			remindAt: first,
			task: {
				key: 'AA-1',
				title: 'One',
				epicKey: 'AA-E1',
				projectKey: 'AA',
				teamSlug: (await app.projects.get('AA')).teamSlug
			}
		});
		await app.reminders.set('AA-1', { remindAt: second });
		expect((await app.reminders.list()).map((r) => r.remindAt)).toEqual([second]);
		expect((await app.reminders.forTask('AA-1'))?.remindAt).toBe(second);
		await app.reminders.clear('AA-1');
		expect(await app.reminders.forTask('AA-1')).toBeNull();
		expect(await app.reminders.list()).toEqual([]);
	});

	it('lists the soonest first', async () => {
		const { app } = await setup();
		await app.epics.create('AA', { title: 'Two', tasks: [{ title: 'Later' }] }, 'seed');
		await app.reminders.set('AA-1', { remindAt: inHours(9) });
		await app.reminders.set('AA-2', { remindAt: inHours(1) });
		expect((await app.reminders.list()).map((r) => r.task.key)).toEqual(['AA-2', 'AA-1']);
	});

	it('rejects a past, far or malformed time', async () => {
		const { app } = await setup();
		for (const remindAt of [inHours(-1), inHours(24 * 400), 'tomorrow'])
			await expect(app.reminders.set('AA-1', { remindAt })).rejects.toMatchObject({
				name: 'ZodError'
			});
		await expect(app.reminders.set('AA-1', { remindAt: inHours(-0.01) })).resolves.toBeDefined();
	});

	it('clears the reminder when set_task_reminder gets a null remindAt', async () => {
		const { app } = await setup();
		const run = (remindAt: string | null) =>
			execute(
				app,
				operationsByName.get('set_task_reminder')!,
				{ task: 'AA-1', remindAt },
				{ actor: 'repo:agent' }
			);
		await run(inHours(3));
		expect(await app.reminders.forTask('AA-1')).not.toBeNull();
		expect(await run(null)).toEqual({ cleared: true });
		expect(await app.reminders.forTask('AA-1')).toBeNull();
	});

	it('keeps reminders personal', async () => {
		const { app, ada } = await setup();
		const mate = await newTeammate(app, ada, 'Cy');
		await app.reminders.set('AA-1', { remindAt: inHours(3) });
		await runAs(mate, async () => {
			expect(await app.reminders.forTask('AA-1')).toBeNull();
			expect(await app.reminders.list()).toEqual([]);
		});
	});

	it('hides tasks of another team', async () => {
		const { app, bob } = await setup();
		await expect(
			runAs(bob, () => app.reminders.set('AA-1', { remindAt: inHours(3) }))
		).rejects.toMatchObject({ status: 404 });
	});

	it('drops reminders on tasks the user can no longer see', async () => {
		const { app, ada } = await setup();
		const mate = await newTeammate(app, ada, 'Cy');
		await runAs(mate, () => app.reminders.set('AA-1', { remindAt: inHours(3) }));
		const left = { ...mate, teamIds: [] };
		await runAs(left, async () => expect(await app.reminders.list()).toEqual([]));
	});
});
