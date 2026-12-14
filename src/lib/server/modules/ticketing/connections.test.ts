import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operations } from '../../api/operations/index.ts';
import { createContainer } from '../../container.ts';
import {
	connectProject,
	teamIdOf,
	testApp,
	testConfig,
	updateTicketing
} from '../../testing/app.ts';

const PROJECT_UUID = '3f1c2a5e-1111-4222-8333-444455556666';
const KEY = randomBytes(32).toString('base64');
const SECRET = 'sk-live-very-secret-123';

async function setup(env: Record<string, string> = { BRIEFLINE_SECRET_KEY: KEY }) {
	const ctx = await testApp(env, (call) =>
		call.url.includes('/work-items/')
			? Response.json({ id: 'issue-uuid' })
			: call.url.endsWith('/states/')
				? Response.json({ results: [{ id: 's1', name: 'Started', group: 'started' }] })
				: Response.json({})
	);
	await ctx.app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
	return ctx;
}

const planeSettings = { workspaceSlug: 'acme', projectId: PROJECT_UUID };

describe('ticketing connections', () => {
	it('stores the secret encrypted and uses it for pushes', async () => {
		const { app, calls } = await setup();
		const connection = await connectProject(app, 'PMA', 'plane', planeSettings, { secret: SECRET });
		expect(connection).toMatchObject({ hasSecret: true, secretSource: 'stored' });

		expect(JSON.stringify(await app.connections.list())).not.toContain(SECRET);

		const epic = await app.epics.create('PMA', { title: 'E', tasks: [{ title: 'T' }] }, 'test');
		await app.epics.update(epic.id, { externalRef: { provider: 'plane', key: 'SOFT-1' } }, 'test');
		await app.ticketing.idle();
		expect(calls[0].init.headers).toMatchObject({ 'x-api-key': SECRET });
	});

	it('refuses to save a secret without BRIEFLINE_SECRET_KEY', async () => {
		const { app } = await setup({ BRIEFLINE_SECRET_KEY: '' });
		await expect(
			app.connections.create({ name: 'x', provider: 'github', secret: SECRET })
		).rejects.toThrow(/BRIEFLINE_SECRET_KEY is not set/);
		expect(await app.connections.list()).toEqual([]);
	});

	it('ignores credential environment variables', async () => {
		const { app, calls } = await testApp({ GITHUB_TOKEN: 'from-env' });
		const connection = await app.connections.create({ name: 'n', provider: 'github' });
		expect(connection).toMatchObject({ hasSecret: false, secretSource: 'none' });
		expect(await app.connections.test(connection.id)).toMatchObject({
			ok: false,
			message: 'No API key saved for this connection'
		});
		expect(calls).toEqual([]);
	});

	it('keeps the secret on update unless it is replaced or cleared', async () => {
		const { app } = await setup();
		const { id } = await app.connections.create({ name: 'GH', provider: 'github', secret: SECRET });
		expect(await app.connections.update(id, { name: 'GitHub' })).toMatchObject({
			name: 'GitHub',
			hasSecret: true
		});
		expect((await app.connections.update(id, { secret: '' })).hasSecret).toBe(true);
		expect(await app.connections.update(id, { clearSecret: true })).toMatchObject({
			hasSecret: false,
			secretSource: 'none'
		});
		await expect(app.connections.update(id, { secret: 'a', clearSecret: true })).rejects.toThrow(
			/not both/
		);
	});

	it('refuses to delete a connection that its team syncs through and lists the projects', async () => {
		const { app } = await setup();
		const connection = await connectProject(app, 'PMA', 'dry-run');
		await expect(app.connections.delete(connection.id)).rejects.toThrow(/ticketing sync/);
		expect((await app.connections.get(connection.id)).usedBy).toEqual([{ key: 'PMA', name: 'PM' }]);
		await app.teamTicketing.clear((await app.projects.get('PMA')).teamId);
		await app.connections.delete(connection.id);
		expect(await app.connections.list()).toEqual([]);
	});

	it('validates connection and project fields against the provider', async () => {
		const { app } = await setup();
		await expect(
			app.connections.create({ name: 'x', provider: 'plane', settings: { projectId: 'p' } })
		).rejects.toThrow(/Unknown connection-level field 'projectId'/);
		await expect(app.connections.create({ name: 'x', provider: 'plane' })).rejects.toThrow(
			/Workspace slug is required/
		);
		const connection = await app.connections.create({
			name: 'x',
			provider: 'plane',
			settings: { workspaceSlug: 'acme' }
		});
		const teamId = (await app.projects.get('PMA')).teamId;
		await expect(
			app.teamTicketing.configure(teamId, { connectionId: connection.id })
		).rejects.toThrow(/Project ID \(UUID\) is required/);
		await expect(
			app.teamTicketing.configure(teamId, {
				connectionId: connection.id,
				target: { projectId: 'p', workspaceSlug: 'x' }
			})
		).rejects.toThrow(/Unknown project-level field 'workspaceSlug'/);
		await expect(
			app.teamTicketing.configure(teamId, {
				connectionId: connection.id,
				target: { projectId: 'p' },
				statusMapping: { dev: { id: 5 as unknown as string, name: 'x' } }
			})
		).rejects.toThrow();
	});

	it('reports a failing check as a result and a working one as ok', async () => {
		const failing = await testApp({}, () => new Response('nope', { status: 401 }));
		const connection = await failing.app.connections.create({
			name: 'GH',
			provider: 'github',
			settings: {}
		});
		const bad = await failing.app.connections.test(connection.id);
		expect(bad.ok).toBe(false);
		expect(bad.message).toContain('No API key');

		const working = await testApp();
		const gh = await working.app.connections.create({
			name: 'GH',
			provider: 'github',
			secret: 't'
		});
		expect(await working.app.connections.test(gh.id)).toMatchObject({ ok: true });
		expect(working.calls[0].url).toBe('https://api.github.com/user');
	});

	it('reports provider failures when listing states as a 502', async () => {
		const { app } = await testApp(
			{ PLANE_API_KEY: 'k' },
			() => new Response('bad key', { status: 401 })
		);
		await app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
		await connectProject(app, 'PMA', 'plane', planeSettings);
		await expect(app.connections.listStates(await teamIdOf(app, 'PMA'))).rejects.toMatchObject({
			status: 502,
			code: 'provider_error'
		});
	});

	it('never returns the secret from any operation', async () => {
		const { app } = await setup();
		const connection = await connectProject(app, 'PMA', 'plane', planeSettings, { secret: SECRET });
		const actor = { actor: 'test' };
		const team = await teamIdOf(app, 'PMA');
		const run = async (name: string, input: object) =>
			JSON.stringify(
				await execute(
					app,
					operations.find((o) => o.name === name)!,
					input,
					actor
				)
			);

		const outputs = [
			await run('create_ticketing_connection', {
				name: 'Another',
				provider: 'github',
				secret: SECRET
			}),
			await run('list_ticketing_connections', {}),
			await run('get_ticketing_connection', { connection: connection.id }),
			await run('update_ticketing_connection', { connection: connection.id, secret: SECRET }),
			await run('test_ticketing_connection', { connection: connection.id }),
			await run('list_ticketing_states', { team }),
			await run('configure_team_ticketing', {
				team,
				connectionId: connection.id,
				target: { projectId: 'p' }
			}),
			await run('get_team_ticketing', { team }),
			await run('get_project', { project: 'PMA' }),
			await run('list_projects', {}),
			await run('list_ticket_providers', {})
		];
		for (const output of outputs) expect(output).not.toContain(SECRET);
	});
});

describe('custom headers', () => {
	const CF = [
		{ name: 'CF-Access-Client-Id', value: 'abc.access' },
		{ name: 'CF-Access-Client-Secret', value: 'cf-secret-value-xyz' }
	];
	const connect = async (
		app: Awaited<ReturnType<typeof withHeaders>>['app'],
		headers: { name: string; value?: string }[] = CF
	) =>
		await app.connections.create({
			name: 'Plane',
			provider: 'plane',
			settings: { workspaceSlug: 'acme' },
			secret: SECRET,
			headers
		});
	const withHeaders = () =>
		testApp({ BRIEFLINE_SECRET_KEY: KEY }, () => Response.json({ results: [] }));
	const sent = (init: RequestInit) => Object.fromEntries(new Headers(init.headers));

	it('sends them with every provider request, and the provider headers win', async () => {
		const { app, calls } = await withHeaders();
		const connection = await connect(app, [...CF, { name: 'X-Trace', value: 't' }]);
		await app.connections.listProjects(connection.id);
		expect(sent(calls[0].init)).toMatchObject({
			'cf-access-client-id': 'abc.access',
			'cf-access-client-secret': 'cf-secret-value-xyz',
			'x-trace': 't',
			'x-api-key': SECRET
		});
	});

	it('sends none without headers and never leaks one connection headers to another', async () => {
		const { app, calls } = await withHeaders();
		const withCf = await connect(app);
		const plain = await app.connections.create({
			name: 'Plain',
			provider: 'plane',
			settings: { workspaceSlug: 'acme' },
			secret: SECRET
		});
		await app.connections.listProjects(plain.id);
		await app.connections.listProjects(withCf.id);
		await app.connections.listProjects(plain.id);
		const [first, second, third] = calls.map((c) => sent(c.init));
		expect(first).not.toHaveProperty('cf-access-client-id');
		expect(second).toHaveProperty('cf-access-client-id');
		expect(third).not.toHaveProperty('cf-access-client-id');
		expect(third).not.toHaveProperty('cf-access-client-secret');
	});

	it('rejects the provider auth header and other invalid headers', async () => {
		const { app } = await setup();
		await expect(connect(app, [{ name: 'X-Api-Key', value: 'x' }])).rejects.toThrow(
			/cannot be overridden/
		);
		await expect(connect(app, [{ name: 'Bad Name', value: 'x' }])).rejects.toThrow(
			/valid HTTP header/
		);
		await expect(connect(app, [{ name: 'X-A' }])).rejects.toThrow(/needs a value/);
	});

	it('exposes names only', async () => {
		const { app } = await setup();
		const connection = await connect(app);
		expect(connection.headers).toEqual([
			{ name: 'CF-Access-Client-Id', hasValue: true },
			{ name: 'CF-Access-Client-Secret', hasValue: true }
		]);
		const actor = { actor: 'test' };
		const run = async (name: string, input: object) =>
			JSON.stringify(
				await execute(
					app,
					operations.find((o) => o.name === name)!,
					input,
					actor
				)
			);
		const outputs = [
			await run('list_ticketing_connections', {}),
			await run('get_ticketing_connection', { connection: connection.id }),
			await run('update_ticketing_connection', { connection: connection.id, headers: CF })
		];
		for (const output of outputs) {
			expect(output).not.toContain('cf-secret-value-xyz');
			expect(output).not.toContain('abc.access');
		}
	});

	it('keeps a stored value when the update omits it, and removes dropped headers', async () => {
		const { app, calls } = await withHeaders();
		const { id } = await connect(app);
		await app.connections.update(id, {
			headers: [{ name: 'cf-access-client-id' }, { name: 'X-New', value: 'n' }]
		});
		expect((await app.connections.get(id)).headers.map((h) => h.name)).toEqual([
			'cf-access-client-id',
			'X-New'
		]);
		await app.connections.listProjects(id);
		expect(sent(calls[0].init)).toMatchObject({
			'cf-access-client-id': 'abc.access',
			'x-new': 'n'
		});
		expect(sent(calls[0].init)).not.toHaveProperty('cf-access-client-secret');
		await expect(app.connections.update(id, { headers: [{ name: 'Other' }] })).rejects.toThrow(
			/needs a value/
		);
		await app.connections.update(id, { name: 'Renamed' });
		expect((await app.connections.get(id)).headers).toHaveLength(2);
		expect((await app.connections.update(id, { headers: [] })).headers).toEqual([]);
	});

	it('needs BRIEFLINE_SECRET_KEY to store headers', async () => {
		const { app } = await setup({ BRIEFLINE_SECRET_KEY: '' });
		await expect(
			app.connections.create({
				name: 'x',
				provider: 'github',
				headers: [{ name: 'X-A', value: 'v' }]
			})
		).rejects.toThrow(/BRIEFLINE_SECRET_KEY/);
	});

	it('keeps the reply body and header values out of provider errors and logs', async () => {
		const failing = await testApp(
			{ BRIEFLINE_SECRET_KEY: KEY },
			() => new Response('denied for cf-secret-value-xyz', { status: 403 })
		);
		const { id } = await failing.app.connections.create({
			name: 'Plane',
			provider: 'plane',
			settings: { workspaceSlug: 'acme' },
			secret: SECRET,
			headers: CF
		});
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const result = await failing.app.connections.test(id);
		expect(result.ok).toBe(false);
		expect(result.message).not.toContain('cf-secret-value-xyz');
		expect(result.message).toBe('Plane check failed: HTTP 403');
		expect(warn.mock.calls.flat().join(' ')).not.toContain('cf-secret-value-xyz');
		warn.mockRestore();
	});
});

describe('unreadable stored secrets', () => {
	async function withOtherKey(env: Record<string, string | undefined>) {
		const first = await setup();
		const connection = await first.app.connections.create({
			name: 'GH',
			provider: 'github',
			secret: SECRET,
			headers: [{ name: 'CF-Access-Client-Id', value: 'id' }]
		});
		const db = first.app.db;
		const app = createContainer(db, { config: testConfig(), env });
		return { app, id: connection.id };
	}
	const otherKey = { BRIEFLINE_SECRET_KEY: randomBytes(32).toString('base64') };

	it('flags a key that changed or is missing and still lists the connection', async () => {
		for (const env of [otherKey, {}]) {
			const { app, id } = await withOtherKey(env);
			expect(await app.connections.get(id)).toMatchObject({
				secretUnreadable: true,
				headersUnreadable: true,
				headers: []
			});
		}
		const { app, id } = await withOtherKey({ BRIEFLINE_SECRET_KEY: KEY });
		expect(await app.connections.get(id)).toMatchObject({
			secretUnreadable: false,
			headersUnreadable: false
		});
	});

	it('replaces unreadable headers when every entry has a value', async () => {
		const { app, id } = await withOtherKey(otherKey);
		const updated = await app.connections.update(id, {
			headers: [{ name: 'CF-Access-Client-Id', value: 'new' }]
		});
		expect(updated).toMatchObject({ headersUnreadable: false, secretUnreadable: true });
		expect(updated.headers.map((h) => h.name)).toEqual(['CF-Access-Client-Id']);
	});

	it('refuses a valueless entry when the saved value cannot be read', async () => {
		const { app, id } = await withOtherKey(otherKey);
		await expect(
			app.connections.update(id, { headers: [{ name: 'CF-Access-Client-Id' }] })
		).rejects.toThrow("CF-Access-Client-Id needs a value, the saved one can't be read");
		expect((await app.connections.get(id)).headersUnreadable).toBe(true);
	});
});

describe('ticket pull settings', () => {
	it('saves autoPull and pullMinutes and rejects other intervals', async () => {
		const { app } = await setup();
		await connectProject(app, 'PMA', 'plane', planeSettings, { secret: SECRET });
		const saved = await updateTicketing(app, 'PMA', { autoPull: true, pullMinutes: 5 });
		expect(saved).toMatchObject({ autoPull: true, pullMinutes: 5 });
		expect((await app.projects.get('PMA')).ticketing).toMatchObject({
			autoPull: true,
			pullMinutes: 5
		});
		await expect(updateTicketing(app, 'PMA', { pullMinutes: 7 as 5 })).rejects.toThrow();
	});
});
