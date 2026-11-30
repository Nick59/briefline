import { describe, expect, it } from 'vitest';
import { userNameSchema } from '#lib/shared/domain/schemas.ts';
import { asSystem } from '../../core/viewer.ts';
import { newUser, testApp } from '../../testing/app.ts';

/** Two users of one team who may share a display name and an agent name. */
async function twoUsers(first: string, second: string) {
	const { app, user, as } = await testApp();
	const other = await as(user, async () => await newUser(app, second, `${second}2@test.dev`));
	const team = await as(user, () => app.teams.create('Shared'));
	const token = await as(user, () => app.teams.createInvite(team.id));
	await as(other, () => app.teams.join(token));
	const [a, b] = await Promise.all([
		app.users.viewerOf(user.userId),
		app.users.viewerOf(other.userId)
	]);
	const project = await as(a!, () =>
		app.projects.create({ key: 'ID', name: 'Id', teamId: team.id }, first)
	);
	const epic = await as(a!, () => app.epics.create(project.key, { title: 'E' }, first));
	return { app, as, a: a!, b: b!, epic };
}

describe('who counts as the viewer themselves', () => {
	it('does not hide a person from another person with the same display name', async () => {
		const { app, as, a, b, epic } = await twoUsers('Twin', 'Twin');
		await as(a, () => app.tasks.create(epic.key, { title: 'By the first twin' }, 'Twin'));
		expect(await as(a, () => app.inbox.count('Twin'))).toBe(0);
		expect(await as(b, () => app.inbox.count('Twin'))).toBe(1);
	});

	it('keeps acknowledgements and own-change filtering apart for users running one agent name', async () => {
		const { app, as, a, b, epic } = await twoUsers('Ada', 'Bob');
		const task = await as(a, () => app.tasks.create(epic.key, { title: 'T' }, 'Ada'));
		const agent = 'briefline:agent';
		expect(await as(a, () => app.inbox.count(agent))).toBe(1);
		expect(await as(b, () => app.inbox.count(agent))).toBe(1);

		await as(b, () => app.inbox.ack(agent, [task.key]));
		expect(await as(b, () => app.inbox.count(agent))).toBe(0);
		expect(await as(a, () => app.inbox.count(agent))).toBe(1);

		await as(a, () => app.comments.add(task.key, { body: 'From a' }, agent));
		expect(await as(b, () => app.inbox.count(agent))).toBe(1);
		expect(await as(a, () => app.inbox.list(agent))).toHaveLength(1);
		const [item] = await as(b, () => app.inbox.list(agent));
		expect(item.ackedBy).toMatchObject([{ agent, upToDate: false }]);
	});
});

describe('internal actors', () => {
	it('keeps a user from taking an internal actor name', () => {
		for (const name of ['ticket-sync', 'Ticket-Sync', 'seed', 'dashboard', 'api'])
			expect(userNameSchema.safeParse(name).success).toBe(false);
	});

	it('lets only the ticket sync context skip the start guards', async () => {
		const { app, user, as } = await testApp();
		await app.projects.create({ key: 'GD', name: 'Guard' }, 'x');
		const epic = await app.epics.create('GD', { title: 'E', tasks: [{ title: 'T' }] }, 'x');
		await app.questions.add(epic.id, { questions: [{ question: 'Which?' }] }, 'x');
		const [task] = (await app.epics.detail(epic.id)).tasks;
		const start = { stage: 'dev', status: 'in_progress' } as const;

		await expect(
			as(user, () => app.tasks.setStage(task.id, start, 'ticket-sync'))
		).rejects.toMatchObject({
			code: 'open_questions'
		});
		await asSystem(() => app.tasks.setStage(task.id, start, 'ticket-sync'), 'ticket-sync');
		expect((await app.tasks.get(task.id)).stages.dev).toBe('in_progress');
	});
});
