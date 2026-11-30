import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createContainer } from '../container.ts';
import { openDatabase, run, type Db } from './connection.ts';
import { newUser, testConfig } from '../testing/app.ts';
import { runAs, setFallbackViewer } from '../core/viewer.ts';

const url = process.env.TEST_DATABASE_URL;

// Real connections run transactions in parallel, which PGlite's single connection cannot show.
describe.skipIf(!url)('node-postgres pool', () => {
	let db: Db;
	let app: ReturnType<typeof createContainer>;

	beforeAll(async () => {
		// The test drops the whole schema.
		if (!/(test|e2e)$/.test(new URL(url!).pathname.slice(1)))
			throw new Error('TEST_DATABASE_URL must name a database ending in test or e2e');
		db = openDatabase(url!);
		await run(db, 'DROP SCHEMA IF EXISTS public CASCADE');
		await run(db, 'DROP SCHEMA IF EXISTS drizzle CASCADE');
		await run(db, 'CREATE SCHEMA public');
		await db.migrate();
		app = createContainer(db, { config: testConfig(), env: {} });
		setFallbackViewer(await newUser(app, 'Pg'));
		await app.projects.create({ key: 'PG', name: 'Postgres' }, 'test');
		await app.epics.create('PG', { title: 'Epic' }, 'test');
	});

	afterAll(async () => {
		setFallbackViewer(null);
		await db.close();
	});

	it('gives parallel task creates distinct keys and positions without deadlocks', async () => {
		await Promise.all(
			Array.from({ length: 24 }, (_, i) => app.tasks.create('PG-E1', { title: `T${i}` }, 'test'))
		);
		const tasks = (await app.epics.detail('PG-E1')).tasks;
		expect(new Set(tasks.map((t) => t.key)).size).toBe(24);
		expect(tasks.map((t) => t.position).sort((a, b) => a - b)).toEqual([...tasks.keys()]);
	});

	it('scopes queries by the viewer teams through the real driver', async () => {
		const other = await newUser(app, 'Other');
		expect(await runAs(other, () => app.projects.list())).toEqual([]);
		await expect(runAs(other, () => app.tasks.get('PG-1'))).rejects.toMatchObject({ status: 404 });
		expect((await app.projects.list()).map((p) => p.key)).toEqual(['PG']);
	});

	it('keeps parallel edits of one task from overwriting each other', async () => {
		const task = await app.tasks.create('PG-E1', { title: 'Shared' }, 'test');
		await Promise.all([
			app.tasks.update(task.id, { title: 'Renamed' }, 'a'),
			app.tasks.update(task.id, { assignee: 'agent-b' }, 'b'),
			app.tasks.update(task.id, { description: 'Described' }, 'c')
		]);
		expect(await app.tasks.get(task.id)).toMatchObject({
			title: 'Renamed',
			assignee: 'agent-b',
			description: 'Described'
		});
	});

	it('numbers activity without gaps or repeats under parallel writes', async () => {
		await Promise.all(
			Array.from({ length: 12 }, (_, i) => app.comments.add('PG-1', { body: `c${i}` }, 'test'))
		);
		const seqs = (await app.activity.list({ limit: 200 })).items.length;
		expect(await app.db.executor.query('SELECT MAX(seq) AS m FROM activity', [])).toMatchObject({
			rows: [{ m: seqs }]
		});
	});

	it('lets only one of many parallel joins take the last use of an invite', async () => {
		const owner = (await app.users.viewerOf((await newUser(app, 'Founder')).userId))!;
		const team = await runAs(owner, () => app.teams.create('Race'));
		const token = await runAs(owner, () => app.teams.createInvite(team.id, 1));
		const joiners = await Promise.all(Array.from({ length: 6 }, (_, i) => newUser(app, `J${i}`)));
		const results = await Promise.allSettled(
			joiners.map((viewer) => runAs(viewer, () => app.teams.join(token)))
		);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect((await runAs(owner, () => app.teams.get(team.id))).members).toHaveLength(2);
	});

	it('does not deadlock when an epic is force-archived while its tasks are edited', async () => {
		for (let i = 0; i < 20; i++) {
			const epic = await app.epics.create(
				'PG',
				{ title: `Race ${i}`, tasks: Array.from({ length: 8 }, (_, n) => ({ title: `t${n}` })) },
				'test'
			);
			const { tasks } = await app.epics.detail(epic.id);
			const results = await Promise.allSettled([
				app.epics.update(epic.id, { archived: true, force: true }, 'a'),
				...tasks.map((t, n) => app.tasks.update(t.id, { title: `Edited ${n}` }, 'b'))
			]);
			const unexpected = results.filter(
				(r) => r.status === 'rejected' && (r.reason as { code?: string }).code === '40P01'
			);
			expect(unexpected).toEqual([]);
		}
	});

	it('rolls everything back and rejects when an in-transaction listener fails', async () => {
		const task = await app.tasks.create('PG-E1', { title: 'Keeps its title' }, 'test');
		const unsubscribe = app.events.subscribe(async () => {
			await run(app.db, 'SELECT * FROM table_that_does_not_exist');
		});
		try {
			await expect(app.tasks.update(task.id, { title: 'Lost' }, 'test')).rejects.toThrow();
		} finally {
			unsubscribe();
		}
		expect((await app.tasks.get(task.id)).title).toBe('Keeps its title');
	});

	it('leaves exactly one owner when the owner transfers the team twice in parallel', async () => {
		const owner = (await app.users.viewerOf((await newUser(app, 'Giver')).userId))!;
		const team = await runAs(owner, () => app.teams.create('Handover'));
		const token = await runAs(owner, () => app.teams.createInvite(team.id));
		const heirs = await Promise.all(['HeirA', 'HeirB'].map((name) => newUser(app, name)));
		for (const heir of heirs) await runAs(heir, () => app.teams.join(token));
		const results = await Promise.allSettled(
			heirs.map((heir) => runAs(owner, () => app.teams.transfer(team.id, heir.userId)))
		);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const { members } = await runAs(heirs[0], () => app.teams.get(team.id));
		expect(members.filter((m) => m.role === 'owner')).toHaveLength(1);
	});

	it('never starts a task after a question that was added before it committed', async () => {
		for (let i = 0; i < 20; i++) {
			const epic = await app.epics.create(
				'PG',
				{ title: `Guard ${i}`, tasks: [{ title: 't' }] },
				'a'
			);
			const [task] = (await app.epics.detail(epic.id)).tasks;
			const [started] = await Promise.allSettled([
				app.tasks.setStage(task.id, { stage: 'dev', status: 'in_progress' }, 'b'),
				app.questions.add(epic.id, { questions: [{ question: 'Which?' }] }, 'c')
			]);
			if (started.status === 'rejected') {
				expect(started.reason).toMatchObject({ code: 'open_questions' });
				continue;
			}
			const { items } = await app.activity.list({ epic: epic.id, ascending: true, limit: 50 });
			const seq = (action: string) => items.findIndex((e) => e.action === action);
			expect(seq('task.stage_changed')).toBeLessThan(seq('question.added'));
		}
	});
});
