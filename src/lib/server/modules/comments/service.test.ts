import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../core/events.ts';
import { connectProject, newTeammate, testApp } from '../../testing/app.ts';
import { all, run } from '../../db/connection.ts';
import { asSystem } from '../../core/viewer.ts';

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
		const second = await app.comments.add('shop-1', { body: 'second **bold**' }, 'repo:claude');
		expect((await app.tasks.detail('SHOP-1')).comments.map((c) => c.id)).toEqual([
			first.id,
			second.id
		]);
		expect(second).toMatchObject({
			taskId: (await app.tasks.get('SHOP-1')).id,
			agent: 'repo:claude',
			author: { name: 'Tester' }
		});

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

	it('lets an agent change only comments of its own user', async () => {
		const { app, as, user } = await setup();
		const comment = await app.comments.add('SHOP-1', { body: 'mine' }, 'repo:claude');
		expect(comment.authorKind).toBe('agent');
		const stranger = await newTeammate(app, user, 'Stranger');
		await expect(
			as(stranger, () => app.comments.update(comment.id, { body: 'hijack' }, 'repo:claude'))
		).rejects.toThrow(expect.objectContaining({ status: 403, code: 'forbidden' }));
		await expect(as(stranger, () => app.comments.delete(comment.id, 'repo:codex'))).rejects.toThrow(
			expect.objectContaining({ status: 403 })
		);
		const edited = await app.comments.update(comment.id, { body: 'edited' }, 'repo:claude');
		expect(edited.body).toBe('edited');
		expect(edited.createdAt).toBe(comment.createdAt);
		expect((await app.tasks.detail('SHOP-1')).comments[0].body).toBe('edited');
		await app.comments.delete(comment.id, 'repo:claude');
		expect((await app.tasks.detail('SHOP-1')).comments).toEqual([]);
		await expect(app.comments.delete(comment.id, 'repo:claude')).rejects.toThrow(/not found/);
	});

	it('treats a name without a colon as a person', async () => {
		const { app } = await setup();
		const comment = await app.comments.add('SHOP-1', { body: 'mine' }, 'Nick');
		const viaDashboard = await app.comments.add('SHOP-1', { body: 'other' }, 'dashboard');
		expect([comment.authorKind, viaDashboard.authorKind]).toEqual(['human', 'human']);

		expect((await app.comments.update(comment.id, { body: 'edited' }, 'Nicolas')).body).toBe(
			'edited'
		);
		await app.comments.delete(comment.id, 'Nicolas');
		await app.comments.delete(viaDashboard.id, 'dashboard');
		expect((await app.tasks.detail('SHOP-1')).comments).toEqual([]);
	});

	it("keeps a teammate from changing another person's comment", async () => {
		const { app, as, user } = await setup();
		const comment = await app.comments.add('SHOP-1', { body: 'mine' }, 'dashboard');
		const mate = await newTeammate(app, user, 'Mate');
		await expect(
			as(mate, () => app.comments.update(comment.id, { body: 'hijack' }, 'dashboard'))
		).rejects.toThrow(expect.objectContaining({ status: 403 }));
		await expect(as(mate, () => app.comments.delete(comment.id, 'dashboard'))).rejects.toThrow(
			expect.objectContaining({ status: 403 })
		);
		expect((await app.comments.update(comment.id, { body: 'ok' }, 'dashboard')).body).toBe('ok');
	});

	it('keeps person and agent comments apart', async () => {
		const { app } = await setup();
		const person = await app.comments.add('SHOP-1', { body: 'p' }, 'dashboard');
		const agent = await app.comments.add('SHOP-1', { body: 'a' }, 'repo:claude');
		await expect(app.comments.update(person.id, { body: 'x' }, 'repo:claude')).rejects.toThrow(
			expect.objectContaining({
				status: 403,
				message: "Only the person can edit a person's comment"
			})
		);
		await expect(app.comments.delete(person.id, 'repo:claude')).rejects.toThrow(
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

		const comment = await app.comments.add('SHOP-1', { body: 'note' }, 'repo:claude');
		await app.comments.update(comment.id, { body: 'note 2' }, 'repo:claude');
		await app.comments.delete(comment.id, 'repo:claude');
		await app.ticketing.idle();

		expect(calls).toEqual([]);
		expect(await app.ticketing.jobs({ epicId: epic.id })).toHaveLength(jobs);
	});

	it('keeps tracker authors as labels that grant nothing, even to a user with the same name', async () => {
		const { app, as, user } = await setup();
		const external = await asSystem(
			() => app.comments.add('SHOP-1', { body: 'From Jira' }, null, { nickname: 'Alice' }),
			'ticket-sync'
		);
		expect(external).toMatchObject({
			author: null,
			authorNickname: 'Alice',
			source: 'ticket-sync',
			authorKind: 'external'
		});
		const alice = await newTeammate(app, user, 'Alice');
		await expect(
			as(alice, () => app.comments.update(external.id, { body: 'mine now' }, 'Alice'))
		).rejects.toMatchObject({ status: 403 });
		await expect(as(alice, () => app.comments.delete(external.id, 'Alice'))).rejects.toMatchObject({
			status: 403
		});
		const [stored] = (await app.tasks.detail('SHOP-1')).comments;
		expect(stored).toMatchObject({ authorNickname: 'Alice', author: null });
	});

	it('shows the current name of a user on their old comments', async () => {
		const { app, user } = await setup();
		await app.comments.add('SHOP-1', { body: 'before' }, 'Tester');
		await run(app.db, "UPDATE users SET name = 'Renamed' WHERE id = :id", { id: user.userId });
		const [comment] = (await app.tasks.detail('SHOP-1')).comments;
		expect(comment.author).toEqual({ userId: user.userId, name: 'Renamed' });
	});
});
