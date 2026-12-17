import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../container.ts';
import { openDatabase, run, type Db } from './connection.ts';
import { PresenceRepository } from '../modules/presence/repository.ts';
import {
	joinTeam,
	newUser,
	TEST_PASSWORD_PARAMS,
	testAttachmentsDir,
	testConfig
} from '../testing/app.ts';
import { FakeMailer } from '../modules/users/mailer.ts';
import { runAs, setFallbackViewer } from '../core/viewer.ts';

const url = process.env.TEST_DATABASE_URL;

// Vitest throws on an export the factory does not name, so every variable the config reads is listed.
vi.mock('$app/env/private', () => ({
	DATABASE_URL: process.env.TEST_DATABASE_URL,
	BRIEFLINE_ATTACHMENTS_DIR: process.env.TEST_ATTACHMENTS_DIR,
	PM_SEED_DEMO: 'false',
	PM_PUBLIC_URL: undefined,
	ANTHROPIC_API_KEY: undefined,
	PM_BRIEF_MODEL: undefined,
	SMTP_HOST: undefined,
	SMTP_FROM: undefined,
	SMTP_PORT: undefined,
	SMTP_USER: undefined,
	SMTP_PASS: undefined,
	TURNSTILE_SITE_KEY: undefined,
	TURNSTILE_SECRET: undefined,
	OIDC_ISSUER: undefined,
	OIDC_CLIENT_ID: undefined,
	OIDC_CLIENT_SECRET: undefined,
	OIDC_NAME: undefined,
	BRIEFLINE_MAIL_FILE: undefined,
	BRIEFLINE_SECRET_KEY: undefined,
	BRIEFLINE_REQUEST_LIMIT: undefined,
	BRIEFLINE_ALLOW_PRIVATE_FETCH: undefined
}));

// Real connections run transactions in parallel, which PGlite's single connection cannot show.
describe.skipIf(!url)('node-postgres pool', () => {
	let db: Db;
	let app: ReturnType<typeof createContainer>;
	const mailer = new FakeMailer();

	beforeAll(async () => {
		// The test drops the whole schema.
		if (!/(test|e2e)$/.test(new URL(url!).pathname.slice(1)))
			throw new Error('TEST_DATABASE_URL must name a database ending in test or e2e');
		db = openDatabase(url!);
		await run(db, 'DROP SCHEMA IF EXISTS public CASCADE');
		await run(db, 'DROP SCHEMA IF EXISTS drizzle CASCADE');
		await run(db, 'CREATE SCHEMA public');
		await db.migrate();
		app = createContainer(db, { config: testConfig(), env: {}, mailer });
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

	it('uses an invite once when its address joins in parallel', async () => {
		const owner = (await app.users.viewerOf((await newUser(app, 'Founder')).userId))!;
		const team = await runAs(owner, () => app.teams.create('Race'));
		const guest = await newUser(app, 'Guest');
		await runAs(owner, () => app.teams.inviteByEmail(team.id, 'guest@test.dev', 'https://x.test'));
		await app.teams.idle();
		const token = mailer.linkTo('guest@test.dev')!.split('/').pop()!;
		await Promise.all(Array.from({ length: 6 }, () => runAs(guest, () => app.teams.join(token))));
		const detail = await runAs(owner, () => app.teams.get(team.id));
		expect(detail.members).toHaveLength(2);
		expect(detail.invites).toHaveLength(0);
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
		const heirs = await Promise.all(['HeirA', 'HeirB'].map((name) => newUser(app, name)));
		for (const heir of heirs) await joinTeam(app, mailer, owner, team.id, heir);
		const results = await Promise.allSettled(
			heirs.map((heir) => runAs(owner, () => app.teams.transfer(team.id, heir.userId)))
		);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const { members } = await runAs(heirs[0], () => app.teams.get(team.id));
		expect(members.filter((m) => m.role === 'owner')).toHaveLength(1);
	});

	it('creates one account when two completions of the same address race', async () => {
		const mailer = new FakeMailer();
		const mailing = createContainer(db, {
			config: testConfig(),
			env: {},
			mailer,
			passwordParams: TEST_PASSWORD_PARAMS
		});
		for (let i = 0; i < 5; i++) {
			const email = `claim${i}@test.dev`;
			await mailing.users.identify(email, { baseUrl: 'https://briefline.test', ip: `10.0.${i}.1` });
			await mailing.users.idle();
			const token = mailer.linkTo(email)!.split('/').pop()!;
			const results = await Promise.allSettled(
				[0, 1].map(() =>
					mailing.users.completeSignup(
						token,
						{ password: 'a long enough password' },
						{ ip: `10.1.${i}.1` }
					)
				)
			);
			expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
			expect(await run(db, `SELECT 1 FROM users WHERE email = '${email}'`)).toMatchObject({
				changes: 1
			});
		}
	});

	it('creates one pending account when two first steps of the same address race', async () => {
		const mailing = createContainer(db, {
			config: testConfig(),
			env: {},
			mailer: new FakeMailer(),
			passwordParams: TEST_PASSWORD_PARAMS
		});
		for (let i = 0; i < 5; i++) {
			const email = `pending${i}@test.dev`;
			await Promise.all(
				[0, 1, 2].map((n) =>
					mailing.users.identify(email, { baseUrl: 'https://briefline.test', ip: `10.2.${i}.${n}` })
				)
			);
			expect(await run(db, `SELECT 1 FROM users WHERE email = '${email}'`)).toMatchObject({
				changes: 1
			});
		}
	});

	it('answers 409 or 404 when a connection is deleted while a project links it', async () => {
		const teamId = (await app.projects.get('PG')).teamId;
		for (let i = 0; i < 8; i++) {
			const connection = await app.connections.create({ name: `c${i}`, provider: 'github' });
			const results = await Promise.allSettled([
				app.connections.delete(connection.id),
				app.teamTicketing.configure(teamId, { connectionId: connection.id })
			]);
			for (const result of results)
				if (result.status === 'rejected')
					expect([404, 409, 400]).toContain((result.reason as { status?: number }).status);
			await app.teamTicketing.clear(teamId);
			await app.connections.delete(connection.id).catch(() => undefined);
		}
	});

	it('rejects U+0000 in text with a validation error instead of a server error', async () => {
		await expect(
			app.tasks.create('PG-E1', { title: 'Null\u0000byte' }, 'test')
		).rejects.toMatchObject({ status: 400 });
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
			// Newest first: the started task is older than the question.
			const actions = (await app.activity.list({ epic: epic.id, limit: 50 })).items.map(
				(e) => e.action
			);
			expect(actions.indexOf('task.stage_changed')).toBeGreaterThan(
				actions.indexOf('question.added')
			);
		}
	});
});

// Shares this file's database, so it cannot run beside the pool tests.
describe.skipIf(!url)('startApp against the real pool', () => {
	afterAll(async () => {
		const { app } = await import('../runtime.ts');
		app().ticketPull.stop();
		await app().db.close();
	});

	it('restores the presence saved before a restart', async () => {
		if (!/(test|e2e)$/.test(new URL(url!).pathname.slice(1)))
			throw new Error('TEST_DATABASE_URL must name a database ending in test or e2e');
		process.env.TEST_ATTACHMENTS_DIR = testAttachmentsDir();
		const db = openDatabase(url!);
		await run(db, 'DROP SCHEMA IF EXISTS public CASCADE');
		await run(db, 'DROP SCHEMA IF EXISTS drizzle CASCADE');
		await run(db, 'CREATE SCHEMA public');
		await db.migrate();
		await run(db, "INSERT INTO users (id, name, created_at) VALUES ('u1', 'Ada', 't')");
		await new PresenceRepository(db).save('u1', {
			actor: 'repo:agent',
			lastSeenAt: new Date().toISOString(),
			transport: 'mcp'
		});
		await db.close();

		const { startApp } = await import('../runtime.ts');
		const started = await startApp();
		const viewer = { userId: 'u1', name: 'Ada', teamIds: [] };
		expect(runAs(viewer, () => started.presence.list()).map((a) => a.actor)).toEqual([
			'repo:agent'
		]);
	});
});
