import { describe, expect, it } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations/index.ts';
import { testApp } from '../../testing/app.ts';

async function setup() {
	const { app } = await testApp();
	const run = async (name: string, input: object = {}, actor = 'dashboard') =>
		(await execute(app, operationsByName.get(name)!, input, { actor })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
	await app.projects.create({ key: 'AA', name: 'Alpha' }, 'seed');
	const epic = await app.epics.create('AA', { title: 'Epic' }, 'repo:claude');
	const actions = (item: { changes: { action: string }[] }) => item.changes.map((c) => c.action);
	return { app, run, epic, actions };
}

describe('inbox', () => {
	it('shows an agent the changes of others, never its own, and shows only new changes after an ack', async () => {
		const { app, run, epic, actions } = await setup();
		const mine = await run('create_task', { epic: epic.key, title: 'Mine' });
		await run('add_task_comment', { task: mine.key, body: 'Please look' });
		await run('set_task_stage_status', { task: mine.key, stage: 'dev', status: 'in_progress' });
		const other = await run('create_task', { epic: epic.key, title: 'Agent task' }, 'repo:claude');
		await run('add_task_comment', { task: other.key, body: 'Done' }, 'repo:claude');

		const inbox = await run('get_inbox', {}, 'repo:claude');
		expect(inbox).toHaveLength(1);
		expect(inbox[0]).toMatchObject({
			kind: 'task',
			key: mine.key,
			id: mine.id,
			teamSlug: (await app.projects.get('AA')).teamSlug,
			title: 'Mine',
			epicKey: epic.key,
			projectKey: 'AA',
			assignee: null,
			ackedBy: []
		});
		expect(actions(inbox[0])).toEqual(['task.created', 'task.commented', 'task.stage_changed']);
		expect(await run('get_inbox', { project: 'AA' }, 'repo:claude')).toHaveLength(1);
		expect(await app.inbox.count('repo:claude')).toBe(1);

		expect(await run('ack_inbox', { items: [mine.key] }, 'repo:claude')).toEqual({
			acknowledged: [mine.key]
		});
		expect(await run('ack_inbox', { items: [mine.key] }, 'repo:claude')).toEqual({
			acknowledged: []
		});
		expect(await run('get_inbox', {}, 'repo:claude')).toEqual([]);
		expect(await app.inbox.count('repo:claude')).toBe(0);

		await run('add_task_comment', { task: mine.key, body: 'Again' });
		expect(await app.inbox.count('repo:claude')).toBe(1);
		expect(actions((await run('get_inbox', {}, 'repo:claude'))[0])).toEqual(['task.commented']);
	});

	it('keeps an acknowledgement per agent and reports who is up to date', async () => {
		const { run, epic, actions } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		expect(await run('get_inbox', {}, 'repo:a')).toHaveLength(1);
		expect(await run('get_inbox', {}, 'repo:b')).toHaveLength(1);

		await run('ack_inbox', { items: [task.key] }, 'repo:a');
		expect(await run('get_inbox', {}, 'repo:a')).toEqual([]);
		const [seenByB] = await run('get_inbox', {}, 'repo:b');
		expect(seenByB.ackedBy).toEqual([
			{ agent: 'repo:a', ackedAt: expect.any(String), upToDate: true }
		]);

		await run('add_task_comment', { task: task.key, body: 'New' });
		const [seenByA] = await run('get_inbox', {}, 'repo:a');
		expect(actions(seenByA)).toEqual(['task.commented']);
		const [seenByB2] = await run('get_inbox', {}, 'repo:b');
		expect(actions(seenByB2)).toEqual(['task.created', 'task.commented']);
		expect(seenByB2.ackedBy[0].upToDate).toBe(false);
	});

	it('does not acknowledge a change newer than the seq the agent saw', async () => {
		const { run, epic, actions } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		const [seen] = await run('get_inbox', {}, 'repo:a');
		await run('add_task_comment', { task: task.key, body: 'Arrived in between' });

		expect(
			await run('ack_inbox', { items: [{ item: task.key, seq: seen.seq }] }, 'repo:a')
		).toEqual({
			acknowledged: [task.key]
		});
		const [rest] = await run('get_inbox', {}, 'repo:a');
		expect(actions(rest)).toEqual(['task.commented']);
		expect(
			await run('ack_inbox', { items: [{ item: task.key, seq: seen.seq }] }, 'repo:a')
		).toEqual({
			acknowledged: []
		});
	});

	it('repeats and interleaves acknowledgements safely', async () => {
		const { run, epic } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		const results = await Promise.all(
			['repo:a', 'repo:b', 'repo:a', 'repo:b'].map((agent) =>
				run('ack_inbox', { items: [task.key] }, agent)
			)
		);
		expect(results.map((r) => r.acknowledged.length)).toEqual([1, 1, 0, 0]);
		expect(await run('get_inbox', {}, 'repo:a')).toEqual([]);
		expect(await run('get_inbox', {}, 'repo:b')).toEqual([]);
	});

	it('flags an epic for the others of whoever opens a thread', async () => {
		const { app, run, epic, actions } = await setup();
		await run(
			'add_epic_questions',
			{ epic: epic.key, questions: [{ question: 'Which?' }] },
			'repo:claude'
		);
		expect(await run('get_inbox', {}, 'repo:claude')).toEqual([]);
		expect(await app.inbox.list('dashboard')).toHaveLength(1);

		await run('add_epic_questions', { epic: epic.key, questions: [{ question: 'Why?' }] });
		const [item] = await run('get_inbox', {}, 'repo:claude');
		expect(item).toMatchObject({
			kind: 'epic',
			key: epic.key,
			epicKey: epic.key,
			projectKey: 'AA'
		});
		expect(item).not.toHaveProperty('assignee');
		expect(actions(item)).toEqual(['question.added']);
		expect(item.changes[0].message).toContain('Added thread');

		expect(await run('ack_inbox', { items: [epic.key] }, 'repo:claude')).toEqual({
			acknowledged: [epic.key]
		});
		expect(await run('get_inbox', {}, 'repo:claude')).toEqual([]);
	});

	it('acknowledges several items at once and nothing when one key is unknown', async () => {
		const { run, epic } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		await run('add_epic_questions', { epic: epic.key, questions: [{ question: 'Why?' }] });
		expect(await run('get_inbox', {}, 'repo:a')).toHaveLength(2);

		await expect(run('ack_inbox', { items: [task.key, 'AA-99'] }, 'repo:a')).rejects.toMatchObject({
			status: 404
		});
		expect(await run('get_inbox', {}, 'repo:a')).toHaveLength(2);

		expect(await run('ack_inbox', { items: [task.key, epic.key] }, 'repo:a')).toEqual({
			acknowledged: [task.key, epic.key]
		});
		expect(await run('get_inbox', {}, 'repo:a')).toEqual([]);
	});

	it('keeps the first flag time, scopes by project and drops deleted tasks', async () => {
		const { app, run, epic } = await setup();
		await app.projects.create({ key: 'BB', name: 'Beta' }, 'seed');
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		const first = (await run('get_inbox', {}, 'repo:a'))[0].flaggedAt;
		await run('add_task_comment', { task: task.key, body: 'x' });
		const [item] = await run('get_inbox', {}, 'repo:a');
		expect(item.flaggedAt).toBe(first);
		expect(item.changes).toHaveLength(2);
		expect(await run('get_inbox', { project: 'BB' }, 'repo:a')).toEqual([]);

		await run('delete_task', { task: task.key });
		expect(await run('get_inbox', {}, 'repo:a')).toEqual([]);
		expect(await app.inbox.count('repo:a')).toBe(0);
	});

	it('shows a person the changes of agents, never their own', async () => {
		const { app, run, epic, actions } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		expect(await app.inbox.list('dashboard')).toEqual([]);
		expect(await app.inbox.count('dashboard')).toBe(0);

		await run('add_task_comment', { task: task.key, body: 'From A' }, 'repo:a');
		const seen = await app.inbox.list('dashboard');
		expect(seen).toHaveLength(1);
		expect(actions(seen[0])).toEqual(['task.commented']);
		expect(await app.inbox.count('dashboard')).toBe(1);
		expect(actions((await run('get_inbox', {}, 'repo:b'))[0])).toEqual([
			'task.created',
			'task.commented'
		]);
		expect(actions((await run('get_inbox', {}, 'repo:a'))[0])).toEqual(['task.created']);
	});

	it('does not count an item whose new changes are all the viewer own', async () => {
		const { app, run, epic } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' }, 'repo:a');
		await run('add_task_comment', { task: task.key, body: 'Mine' }, 'repo:a');
		expect(await run('get_inbox', {}, 'repo:a')).toEqual([]);
		expect(await app.inbox.count('repo:a')).toBe(0);
		expect(await app.inbox.list('dashboard')).toHaveLength(1);

		await run('add_task_comment', { task: task.key, body: 'Mine too' });
		expect(await app.inbox.list('dashboard')).toHaveLength(1);
		await app.inbox.markSeen([task.key]);
		await run('add_task_comment', { task: task.key, body: 'Person own' });
		expect(await app.inbox.list('dashboard')).toEqual([]);
		expect(await app.inbox.count('dashboard')).toBe(0);
		expect(await app.inbox.count('repo:a')).toBe(1);
	});

	it('marks seen for the person only', async () => {
		const { app, run, epic } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' }, 'repo:a');
		expect(await run('mark_inbox_seen', { items: [task.id] })).toEqual({
			acknowledged: [task.key]
		});
		expect(await app.inbox.count('dashboard')).toBe(0);
		expect(await run('get_inbox', {}, 'repo:b')).toHaveLength(1);

		await run('add_task_comment', { task: task.key, body: 'More' }, 'repo:b');
		expect(await app.inbox.count('dashboard')).toBe(1);
	});

	it('shows an item again to an agent when another agent changes it after its ack', async () => {
		const { run, epic, actions } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' });
		await run('ack_inbox', { items: [task.key] }, 'repo:a');
		expect(await run('get_inbox', {}, 'repo:a')).toEqual([]);
		await run('add_task_comment', { task: task.key, body: 'From B' }, 'repo:b');
		expect(actions((await run('get_inbox', {}, 'repo:a'))[0])).toEqual(['task.commented']);
	});

	it('refuses acknowledgements under a person name', async () => {
		const { run, epic } = await setup();
		const task = await run('create_task', { epic: epic.key, title: 'T' }, 'repo:a');
		await expect(run('ack_inbox', { items: [task.key] })).rejects.toMatchObject({
			status: 400
		});
	});
});
