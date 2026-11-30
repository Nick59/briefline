import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../core/events.ts';
import { connectProject, testApp } from '../../testing/app.ts';
import { all } from '../../db/connection.ts';

async function setup() {
	const ctx = await testApp({ GITHUB_TOKEN: 't' });
	const { app } = ctx;
	await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	await app.epics.create(
		'SHOP',
		{ title: 'Checkout', tasks: [{ title: 'One' }, { title: 'Two' }] },
		'test'
	);
	const events: DomainEvent[] = [];
	app.events.subscribe((event) => {
		events.push(event);
	});
	return { ...ctx, events };
}

describe('task comments', () => {
	it('lists comments oldest first and counts them on task lists', async () => {
		const { app } = await setup();
		const first = await app.comments.add('SHOP-1', { body: 'first' }, 'nick');
		const second = await app.comments.add('shop-1', { body: 'second **bold**' }, 'claude');
		expect((await app.tasks.detail('SHOP-1')).comments.map((c) => c.id)).toEqual([
			first.id,
			second.id
		]);
		expect(second).toMatchObject({ taskId: (await app.tasks.get('SHOP-1')).id, author: 'claude' });

		const counts = (await app.epics.detail('SHOP-E1')).tasks.map((t) => [t.key, t.commentCount]);
		expect(counts).toEqual([
			['SHOP-1', 2],
			['SHOP-2', 0]
		]);
		expect((await app.tasks.get('SHOP-1')).commentCount).toBe(2);
		expect((await app.tasks.detail('SHOP-1')).comments.map((c) => c.body)).toEqual([
			'first',
			'second **bold**'
		]);
		expect((await app.epics.detail('SHOP-E1')).tasks.map((t) => t.commentCount)).toEqual([2, 0]);
	});

	it('rejects an empty comment and an unknown task', async () => {
		const { app } = await setup();
		await expect(app.comments.add('SHOP-1', { body: '   ' }, 'nick')).rejects.toThrow();
		await expect(app.comments.add('SHOP-99', { body: 'x' }, 'nick')).rejects.toThrow(/not found/);
	});

	it('lets an agent change only its own comments', async () => {
		const { app } = await setup();
		const comment = await app.comments.add('SHOP-1', { body: 'mine' }, 'claude');
		expect(comment.authorKind).toBe('agent');
		await expect(app.comments.update(comment.id, { body: 'hijack' }, 'codex')).rejects.toThrow(
			expect.objectContaining({ status: 403, code: 'forbidden' })
		);
		await expect(app.comments.delete(comment.id, 'codex')).rejects.toThrow(
			expect.objectContaining({ status: 403 })
		);
		const edited = await app.comments.update(comment.id, { body: 'edited' }, 'claude');
		expect(edited.body).toBe('edited');
		expect(edited.createdAt).toBe(comment.createdAt);
		expect((await app.tasks.detail('SHOP-1')).comments[0].body).toBe('edited');
		await app.comments.delete(comment.id, 'claude');
		expect((await app.tasks.detail('SHOP-1')).comments).toEqual([]);
		await expect(app.comments.delete(comment.id, 'claude')).rejects.toThrow(/not found/);
	});

	it('keeps a person comment editable by the person after a profile rename', async () => {
		const { app } = await setup();
		await app.profile.update({ name: 'Nick', role: 'developer', codingLevel: 'expert' });
		const comment = await app.comments.add('SHOP-1', { body: 'mine' }, 'Nick');
		const viaDashboard = await app.comments.add('SHOP-1', { body: 'other' }, 'dashboard');
		expect([comment.authorKind, viaDashboard.authorKind]).toEqual(['human', 'human']);

		await app.profile.update({ name: 'Nicolas', role: 'developer', codingLevel: 'expert' });
		expect((await app.comments.update(comment.id, { body: 'edited' }, 'Nicolas')).body).toBe(
			'edited'
		);
		await app.comments.delete(comment.id, 'Nicolas');
		await app.comments.delete(viaDashboard.id, 'dashboard');
		expect((await app.tasks.detail('SHOP-1')).comments).toEqual([]);
	});

	it('keeps person and agent comments apart', async () => {
		const { app } = await setup();
		const person = await app.comments.add('SHOP-1', { body: 'p' }, 'dashboard');
		const agent = await app.comments.add('SHOP-1', { body: 'a' }, 'claude');
		await expect(app.comments.update(person.id, { body: 'x' }, 'claude')).rejects.toThrow(
			expect.objectContaining({
				status: 403,
				message: "Only the person can edit a person's comment"
			})
		);
		await expect(app.comments.delete(person.id, 'claude')).rejects.toThrow(
			expect.objectContaining({ status: 403 })
		);
		await expect(app.comments.update(agent.id, { body: 'x' }, 'dashboard')).rejects.toThrow(
			expect.objectContaining({ status: 403 })
		);
		await expect(app.comments.delete(agent.id, 'dashboard')).rejects.toThrow(
			expect.objectContaining({ status: 403 })
		);
	});

	it('removes comments with their task', async () => {
		const { app } = await setup();
		const comment = await app.comments.add('SHOP-1', { body: 'x' }, 'nick');
		await app.tasks.delete('SHOP-1', 'nick');
		expect(await all(app.db, 'SELECT id FROM task_comments WHERE id = ?', [comment.id])).toEqual(
			[]
		);
	});

	it('emits events linked to the task and logs readable activity', async () => {
		const { app, events } = await setup();
		const comment = await app.comments.add('SHOP-1', { body: 'x'.repeat(600) }, 'nick');
		await app.comments.update(comment.id, { body: 'short' }, 'nick');
		await app.comments.delete(comment.id, 'nick');
		const task = await app.tasks.get('SHOP-1');
		const relevant = events.filter((e) => e.type.startsWith('task.comment'));
		expect(relevant.map((e) => e.type)).toEqual([
			'task.commented',
			'task.comment_updated',
			'task.comment_deleted'
		]);
		expect(relevant[0]).toMatchObject({ taskId: task.id, epicId: task.epicId, actor: 'nick' });
		expect((relevant[0].data as { body: string }).body).toHaveLength(500);
		expect(relevant[0].data).toMatchObject({ key: 'SHOP-1', title: 'One', commentId: comment.id });

		const messages = (await app.activity.forProject('SHOP')).items.map((i) => i.message);
		expect(messages).toEqual(
			expect.arrayContaining([
				'Commented on SHOP-1 “One”',
				'Edited a comment on SHOP-1 “One”',
				'Deleted a comment on SHOP-1 “One”'
			])
		);
		expect((await app.activity.forProject('SHOP')).items[0].target).toMatchObject({
			taskKey: 'SHOP-1'
		});
	});

	it('does not mirror task comments onto an epic ticket', async () => {
		const { app, calls } = await setup();
		await connectProject(app, 'SHOP', 'github', { repo: 'acme/shop' });
		const epic = await app.epics.get('SHOP-E1');
		await app.epics.update(epic.id, { externalRef: { provider: 'github', key: '#42' } }, 'test');
		await app.ticketing.idle();
		calls.length = 0;
		const jobs = (await app.ticketing.jobs({ epicId: epic.id })).length;

		const comment = await app.comments.add('SHOP-1', { body: 'note' }, 'claude');
		await app.comments.update(comment.id, { body: 'note 2' }, 'claude');
		await app.comments.delete(comment.id, 'claude');
		await app.ticketing.idle();

		expect(calls).toEqual([]);
		expect(await app.ticketing.jobs({ epicId: epic.id })).toHaveLength(jobs);
	});
});
