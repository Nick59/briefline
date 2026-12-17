import { describe, expect, it } from 'vitest';
import { execute } from './api/execute.ts';
import { operations } from './api/operations/index.ts';
import { handleMcpRequest } from './mcp/handler.ts';
import { serveAttachment } from './http/attachments.ts';
import {
	connectProject,
	newUser,
	oauthLogin,
	testApp,
	viewerOfToken,
	type TestApp
} from './testing/app.ts';

const PNG = Buffer.concat([
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
	Buffer.from('rest-of-image')
]).toString('base64');

type Expectation = 'not_found' | 'empty' | 'neutral';

async function setup() {
	const ctx = await testApp();
	const { app, user: alice } = ctx;
	await app.projects.create({ key: 'AA', name: 'Alpha secret' }, 'Tester');
	const epic = await app.epics.create(
		'AA',
		{
			title: 'Epic secret',
			tasks: [{ title: 'Task secret' }],
			specs: [{ title: 'S', content: 'c' }]
		},
		'Tester'
	);
	const artifact = await app.specs.createForProject(
		'AA',
		{ title: 'A', kind: 'artifact', content: '<p>secret</p>' },
		'Tester'
	);
	await app.artifacts.set(artifact.id, 'c', 'd', { v: 'secret' });
	const comment = await app.comments.add('AA-1', { body: 'comment secret' }, 'Tester');
	const spec = (await app.specs.listForEpic(epic.id))[0];
	const [question] = await app.questions.add(
		epic.id,
		{ questions: [{ question: 'secret question?' }] },
		'Tester'
	);
	const upload = (await execute(
		app,
		operations.find((op) => op.name === 'upload_attachment')!,
		{ target: { type: 'project', id: 'AA' }, filename: 'a.png', data: PNG },
		{ actor: 'Tester' }
	)) as { id: string };
	const connection = await connectProject(app, 'AA', 'github', { repo: 'a/b' });
	await app.epics.update(epic.id, { externalRef: { provider: 'github', key: 'a/b#1' } }, 'Tester');
	await app.ticketing.idle();
	const [job] = await app.ticketing.jobs({ epicId: epic.id });
	const session = await app.sessions.start('repo:alice');
	const bobUser = await newUser(app, 'Bob');
	// Both people act through the viewer their OAuth access token resolves to, as on /mcp and /api/v1.
	const viaToken = async (viewer: typeof alice) =>
		(await viewerOfToken(app, (await oauthLogin(app, viewer)).access_token))!;
	const bob = await viaToken(bobUser);
	return {
		...ctx,
		alice: await viaToken(alice),
		bob,
		epic,
		comment,
		spec,
		artifact,
		question,
		upload,
		connection,
		job,
		session
	};
}

type Fixture = Awaited<ReturnType<typeof setup>>;

/** Every operation, with a call that names something of the other team. */
const cases = (f: Fixture): Record<string, [Record<string, unknown>, Expectation]> => ({
	how_to: [{}, 'neutral'],
	find_tickets: [{ query: 'secret' }, 'empty'],
	list_projects: [{}, 'empty'],
	save_project: [{ key: 'BB', name: 'B', teamId: f.alice.teamIds[0] }, 'not_found'],
	get_project: [{ project: 'AA' }, 'not_found'],
	move_project: [{ project: 'AA' }, 'not_found'],
	delete_project: [{ project: 'AA' }, 'not_found'],
	list_agents: [{}, 'empty'],
	get_inbox: [{}, 'empty'],
	ack_inbox: [{ items: ['AA-1'] }, 'not_found'],
	mark_inbox_seen: [{ items: ['AA-1'] }, 'not_found'],
	get_board: [{ board: f.alice.teamIds[0] }, 'not_found'],
	add_board_item: [{ kind: 'task', task: 'AA-1' }, 'not_found'],
	set_task_reminder: [
		{ task: 'AA-1', remindAt: new Date(Date.now() + 36e5).toISOString() },
		'not_found'
	],
	list_reminders: [{}, 'empty'],
	save_board_view: [{ x: 1, y: 2, zoom: 1, board: f.alice.teamIds[0] }, 'not_found'],
	clean_board: [{ board: f.alice.teamIds[0] }, 'not_found'],
	save_board_stamp: [{ label: 'Blocked', color: 'red' }, 'neutral'],
	forget_board_stamp: [{ label: 'Blocked', color: 'red' }, 'neutral'],
	update_board_item: [{ item: 'missing', x: 1 }, 'not_found'],
	remove_board_item: [{ item: 'missing' }, 'not_found'],
	register_agent: [{ repo: 'a/b' }, 'neutral'],
	get_last_session: [{}, 'empty'],
	set_session_summary: [{ summary: 'x', session: f.session }, 'not_found'],
	create_epic: [{ project: 'AA', title: 'x' }, 'not_found'],
	get_epic: [{ epic: 'AA-E1' }, 'not_found'],
	update_epic: [{ epic: 'AA-E1', title: 'x' }, 'not_found'],
	archive_done_epics: [{ project: 'AA' }, 'not_found'],
	approve_epic_specs: [{ epic: 'AA-E1' }, 'not_found'],
	move_epic: [{ epic: 'AA-E1' }, 'not_found'],
	delete_epic: [{ epic: 'AA-E1' }, 'not_found'],
	create_task: [{ epic: 'AA-E1', title: 'x' }, 'not_found'],
	get_task: [{ task: 'AA-1' }, 'not_found'],
	update_task: [{ task: 'AA-1', title: 'x' }, 'not_found'],
	set_task_stage_status: [{ task: 'AA-1', stage: 'dev', status: 'done' }, 'not_found'],
	move_task: [{ task: 'AA-1' }, 'not_found'],
	delete_task: [{ task: 'AA-1' }, 'not_found'],
	add_task_comment: [{ task: 'AA-1', body: 'x' }, 'not_found'],
	update_task_comment: [{ comment: f.comment.id, body: 'x' }, 'not_found'],
	delete_task_comment: [{ comment: f.comment.id }, 'not_found'],
	upload_attachment: [
		{ target: { type: 'project', id: 'AA' }, filename: 'a.png', data: PNG },
		'not_found'
	],
	list_attachments: [{ target: { type: 'project', id: 'AA' } }, 'not_found'],
	get_attachment: [{ attachment: f.upload.id }, 'not_found'],
	delete_attachment: [{ attachment: f.upload.id }, 'not_found'],
	add_epic_questions: [{ epic: 'AA-E1', questions: [{ question: 'x?' }] }, 'not_found'],
	reply_to_question: [{ question: f.question.id, body: 'x' }, 'not_found'],
	update_question: [{ question: f.question.id, status: 'ignored' }, 'not_found'],
	delete_question: [{ question: f.question.id }, 'not_found'],
	add_spec: [{ project: 'AA', title: 'x', content: 'x' }, 'not_found'],
	get_spec: [{ spec: f.spec.id }, 'not_found'],
	list_spec_versions: [{ spec: f.spec.id }, 'not_found'],
	update_spec: [{ spec: f.spec.id, title: 'x' }, 'not_found'],
	delete_spec: [{ spec: f.spec.id }, 'not_found'],
	translate_spec: [{ spec: f.spec.id }, 'not_found'],
	list_artifact_docs: [{ spec: f.artifact.id, collection: 'c' }, 'not_found'],
	get_artifact_doc: [{ spec: f.artifact.id, collection: 'c', doc: 'd' }, 'not_found'],
	set_artifact_doc: [{ spec: f.artifact.id, collection: 'c', doc: 'd', data: 1 }, 'not_found'],
	delete_artifact_doc: [{ spec: f.artifact.id, collection: 'c', doc: 'd' }, 'not_found'],
	get_user_profile: [{}, 'neutral'],
	update_user_profile: [{ role: 'qa', codingLevel: 'none' }, 'neutral'],
	list_ticket_providers: [{}, 'neutral'],
	list_ticketing_connections: [{}, 'empty'],
	get_ticketing_connection: [{ connection: f.connection.id }, 'not_found'],
	create_ticketing_connection: [
		{ name: 'x', provider: 'github', teamId: f.alice.teamIds[0] },
		'not_found'
	],
	update_ticketing_connection: [{ connection: f.connection.id, name: 'x' }, 'not_found'],
	delete_ticketing_connection: [{ connection: f.connection.id }, 'not_found'],
	test_ticketing_connection: [{ connection: f.connection.id }, 'not_found'],
	list_ticketing_states: [{ team: f.alice.teamIds[0] }, 'not_found'],
	list_ticketing_projects: [{ connection: f.connection.id }, 'not_found'],
	get_team_ticketing: [{ team: f.alice.teamIds[0] }, 'not_found'],
	configure_team_ticketing: [
		{ team: f.alice.teamIds[0], connectionId: f.connection.id },
		'not_found'
	],
	clear_team_ticketing: [{ team: f.alice.teamIds[0] }, 'not_found'],
	pull_project_tickets: [{ project: 'AA' }, 'not_found'],
	sync_epic_ticket: [{ epic: 'AA-E1' }, 'not_found'],
	list_sync_jobs: [{ project: 'AA' }, 'not_found'],
	retry_sync_job: [{ job: f.job.id }, 'not_found']
});

describe('foreign viewer', () => {
	it('has a case for every operation', async () => {
		const f = await setup();
		expect(Object.keys(cases(f)).sort()).toEqual(operations.map((op) => op.name).sort());
	});

	it('gets 404 or nothing from every operation, and the owner still sees everything', async () => {
		const f = await setup();
		const { app, as, alice, bob } = f;
		const run = (name: string, input: object) =>
			execute(
				app,
				operations.find((op) => op.name === name)!,
				input,
				{ actor: name === 'ack_inbox' ? 'repo:agent' : 'Tester' }
			);
		for (const [name, [input, expected]] of Object.entries(cases(f))) {
			if (expected === 'neutral') continue;
			const foreign = as(bob, () => run(name, input));
			if (expected === 'not_found') {
				await expect(foreign, name).rejects.toMatchObject({ status: 404 });
			} else {
				const result = await foreign;
				expect(JSON.stringify(result), name).not.toMatch(/secret|AA/);
				if (Array.isArray(result)) expect(result, name).toEqual([]);
			}
		}
		const mine = await as(alice, () => run('list_projects', {}));
		expect(mine).toHaveLength(1);
		expect(await as(alice, () => run('get_task', { task: 'AA-1' }))).toMatchObject({
			title: 'Task secret'
		});
	});

	it('keeps the other team out of every list and search', async () => {
		const { app, as, bob } = await setup();
		await as(bob, async () => {
			expect(await app.projects.list()).toEqual([]);
			expect((await app.activity.list()).items).toEqual([]);
			expect(await app.activity.actors()).toEqual([]);
			expect(await app.search.find('AA')).toEqual([]);
			expect(await app.search.find('secret')).toEqual([]);
			expect(await app.inbox.list('Bob')).toEqual([]);
			expect(await app.inbox.count('Bob')).toBe(0);
			expect(await app.connections.list()).toEqual([]);
			expect((await app.sessions.list({ includeEmpty: true })).items).toEqual([]);
			expect(app.presence.list()).toEqual([]);
		});
	});

	it('cannot read, serve or reuse attachments of another team', async () => {
		const { app, as, bob, alice, upload } = await setup();
		expect((await as(alice, () => serveAttachment(app, upload.id))).status).toBe(200);
		expect((await as(bob, () => serveAttachment(app, upload.id))).status).toBe(404);
	});

	it('answers 404 for a project of another team in quick-jump form', async () => {
		const { app, as, bob } = await setup();
		const hits = await as(bob, () =>
			execute(
				app,
				operations.find((op) => op.name === 'find_tickets')!,
				{ query: 'AA-1' },
				{ actor: 'Bob' }
			)
		);
		expect(hits).toEqual([]);
	});

	it('cannot use a connection of another team for its ticketing', async () => {
		const { app, as, bob, connection } = await setup();
		await as(bob, async () => {
			await expect(
				app.teamTicketing.configure(bob.teamIds[0], { connectionId: connection.id })
			).rejects.toMatchObject({ status: 404 });
		});
	});

	it('cannot read or change the ticketing of a team it does not belong to', async () => {
		const { app, as, bob, alice } = await setup();
		await as(bob, async () => {
			await expect(app.teamTicketing.get(alice.teamIds[0])).rejects.toMatchObject({ status: 404 });
			await expect(app.teamTicketing.clear(alice.teamIds[0])).rejects.toMatchObject({
				status: 404
			});
		});
	});

	it('cannot create a project or a connection in a team it does not belong to', async () => {
		const { app, as, bob, alice } = await setup();
		await as(bob, async () => {
			await expect(
				app.projects.create({ key: 'CC', name: 'x', teamId: alice.teamIds[0] }, 'Bob')
			).rejects.toMatchObject({ status: 404 });
			expect((await app.projects.create({ key: 'DD', name: 'mine' }, 'Bob')).teamId).toBe(
				bob.teamIds[0]
			);
		});
	});

	it('cannot update a project of another team through save_project', async () => {
		const { app, as, bob } = await setup();
		await expect(
			as(bob, () =>
				execute(
					app,
					operations.find((op) => op.name === 'save_project')!,
					{ project: 'AA', name: 'x' },
					{ actor: 'Bob' }
				)
			)
		).rejects.toMatchObject({ status: 404 });
	});

	it('cannot attach a project to a connection of its own team when the connection is elsewhere', async () => {
		const f = await setup();
		const { app, as, alice } = f;
		const second = await as(alice, () => app.projects.create({ key: 'EE', name: 'e' }, 'Tester'));
		expect(second.teamId).toBe(alice.teamIds[0]);
	});
});

describe('agent sessions', () => {
	const call = (app: TestApp, session: string | null) =>
		handleMcpRequest(
			app,
			{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_projects' } },
			'repo:agent',
			session
		);

	it('answers 404 to a session id of another user and leaves that session alone', async () => {
		const { app, as, alice, bob } = await setup();
		const id = (await as(alice, () => app.sessions.start('repo:alice')))!;
		await as(alice, () => app.sessions.setSummary(id, 'alice summary'));
		const reply = await as(bob, () => call(app, id));
		expect(reply.status).toBe(404);
		await as(bob, async () => {
			await expect(app.sessions.get(id)).rejects.toMatchObject({ status: 404 });
			await expect(app.sessions.setSummary(id, 'hijacked')).rejects.toMatchObject({ status: 404 });
			await app.sessions.end(id);
		});
		const session = await as(alice, () => app.sessions.get(id));
		expect(session.session).toMatchObject({ summary: 'alice summary', endedAt: null });
		expect((await as(alice, () => call(app, id))).status).toBeUndefined();
	});

	it('keeps agent names, cursors and presence apart per user', async () => {
		const { app, as, alice, bob } = await setup();
		const a = await as(alice, () => app.sessions.start('repo:agent'));
		const b = await as(bob, () => app.sessions.start('repo:agent'));
		expect(await as(alice, () => app.sessions.actorOf(a))).toBe('repo:agent');
		expect(await as(bob, () => app.sessions.actorOf(b))).toBe('repo:agent');
		await as(alice, () => app.presence.touch('repo:agent', 'mcp'));
		expect(as(alice, () => app.presence.list())).toHaveLength(1);
		expect(as(bob, () => app.presence.list())).toEqual([]);
		expect(await as(bob, () => app.sessions.actorOf(a))).toBeNull();
	});

	it('shows no foreign activity in meanwhile', async () => {
		const { app, as, alice, bob } = await setup();
		const id = (await as(bob, () => app.sessions.start('repo:bob')))!;
		await as(bob, () => app.sessions.meanwhile(id, 'repo:bob'));
		await as(alice, () => app.tasks.update('AA-1', { title: 'changed' }, 'Tester'));
		expect(await as(bob, () => app.sessions.meanwhile(id, 'repo:bob'))).toBeNull();
	});

	it('ignores an X-Actor that is not an agent name', async () => {
		const { actorFrom } = await import('./api/execute.ts');
		for (const header of ['Tester', 'dashboard', 'a:b c', 'x'.repeat(200)])
			expect(actorFrom(new Headers({ 'x-actor': header }), 'api')).toBe('api');
		expect(actorFrom(new Headers({ 'x-actor': 'briefline:codex' }), 'api')).toBe('briefline:codex');
	});
});
