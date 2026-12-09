import { describe, expect, it } from 'vitest';
import { run } from '../db/connection.ts';
import { testApp } from '../testing/app.ts';
import { asSystem } from './viewer.ts';

describe('authors of questions, blocks, approvals and uploads', () => {
	it('links the user and the agent label, and shows the user current name after a rename', async () => {
		const { app, user } = await testApp();
		await app.projects.create({ key: 'AU', name: 'Authors' }, 'x');
		const epic = await app.epics.create('AU', { title: 'E', tasks: [{ title: 'T' }] }, 'x');
		const [asked] = await app.questions.add(
			epic.id,
			{ questions: [{ question: 'Q?' }] },
			'repo:claude'
		);
		const task = (await app.epics.detail(epic.id)).tasks[0];
		await app.tasks.block(task.id, {}, 'repo:claude');
		expect(asked.askedBy).toEqual({
			user: { userId: user.userId, name: 'Tester' },
			agent: 'repo:claude',
			source: null
		});

		await run(app.db, "UPDATE users SET name = 'Renamed' WHERE id = :id", { id: user.userId });
		expect((await app.questions.get(asked.id)).askedBy.user?.name).toBe('Renamed');
		expect((await app.tasks.get(task.id)).blockedBy).toMatchObject({
			user: { userId: user.userId, name: 'Renamed' },
			agent: 'repo:claude'
		});
	});

	it('stores internal work with a source and no user or name', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'IN', name: 'Internal' }, 'x');
		const epic = await app.epics.create('IN', { title: 'E' }, 'x');
		await asSystem(() => app.epics.approveSpecs(epic.id, 'seed'), 'seed');
		expect((await app.epics.get(epic.id)).specsApprovedBy).toEqual({
			user: null,
			agent: null,
			source: 'seed'
		});
	});
});
