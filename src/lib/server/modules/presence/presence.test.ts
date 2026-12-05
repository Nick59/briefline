import { describe, expect, it } from 'vitest';
import { PRESENCE_OFFLINE_MS, PRESENCE_ONLINE_MS } from '#lib/shared/domain/constants.ts';
import { presenceStatus, type PresenceSnapshot } from '#lib/shared/domain/presence.ts';
import { testConfig, useTestUser } from '../../testing/app.ts';
import { asSystem, setFallbackViewer } from '../../core/viewer.ts';
import { createContainer } from '../../container.ts';
import { all, one, type Db } from '../../db/connection.ts';
import { testDb } from '../../testing/pglite.ts';
import { handleMcp } from '../../mcp/handler.ts';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations/index.ts';

async function setup(db?: Db, start = Date.parse('2026-01-01T00:00:00Z')) {
	const reuse = db !== undefined;
	db ??= await testDb();
	const time = { now: start };
	const app = createContainer(db, { config: testConfig(), env: {}, clock: () => time.now });
	await app.presence.load();
	if (reuse) {
		const user = await one<{ id: string }>(db, 'SELECT id FROM users ORDER BY created_at LIMIT 1');
		setFallbackViewer(await asSystem(() => app.users.viewerOf(user!.id)));
	} else await useTestUser(app);
	const events: PresenceSnapshot[] = [];
	app.presence.subscribe((s) => {
		events.push(s);
	});
	return { app, db, time, events };
}

const rows = (db: Db) =>
	all<{ actor: string; last_seen_at: string }>(
		db,
		'SELECT actor, last_seen_at FROM agent_presence'
	);

describe('presence', () => {
	it('records agents and ignores people and anonymous callers', async () => {
		const { app, db } = await setup();
		expect(await app.presence.touch('repo:codex', 'mcp')).toBe(true);
		for (const actor of ['dashboard', 'seed', 'Tester', 'api', 'mcp']) {
			expect(await app.presence.touch(actor, 'api')).toBe(false);
		}
		expect(app.presence.list().map((a) => a.actor)).toEqual(['repo:codex']);
		expect((await rows(db)).map((r) => r.actor)).toEqual(['repo:codex']);
	});

	it('computes the status at the 5 and 20 minute boundaries', () => {
		const t = 1_000_000;
		expect(presenceStatus(t, t + PRESENCE_ONLINE_MS - 1)).toBe('online');
		expect(presenceStatus(t, t + PRESENCE_ONLINE_MS)).toBe('away');
		expect(presenceStatus(t, t + PRESENCE_OFFLINE_MS - 1)).toBe('away');
		expect(presenceStatus(t, t + PRESENCE_OFFLINE_MS)).toBe('offline');
	});

	it('orders agents by most recent request', async () => {
		const { app, time } = await setup();
		await app.presence.touch('repo:a', 'mcp');
		time.now += 1000;
		await app.presence.touch('repo:b', 'api');
		time.now += 1000;
		await app.presence.touch('repo:a', 'mcp');
		expect(app.presence.list().map((x) => x.actor)).toEqual(['repo:a', 'repo:b']);
	});

	it('writes at most once per 30 seconds per actor and keeps the latest in memory', async () => {
		const { app, db, time } = await setup();
		await app.presence.touch('repo:codex', 'mcp');
		const first = (await rows(db))[0].last_seen_at;
		time.now += 10_000;
		await app.presence.touch('repo:codex', 'mcp');
		expect((await rows(db))[0].last_seen_at).toBe(first);
		expect(app.presence.list()[0].lastSeenAt).toBe(new Date(time.now).toISOString());
		time.now += 20_000;
		await app.presence.touch('repo:codex', 'mcp');
		expect((await rows(db))[0].last_seen_at).toBe(new Date(time.now).toISOString());
	});

	it('emits when an agent comes online and at most every 30 seconds after', async () => {
		const { app, time, events } = await setup();
		await app.presence.touch('repo:codex', 'mcp');
		expect(events).toHaveLength(1);
		time.now += 5000;
		await app.presence.touch('repo:codex', 'mcp');
		expect(events).toHaveLength(1);
		time.now += 25_000;
		await app.presence.touch('repo:codex', 'mcp');
		expect(events).toHaveLength(2);
		time.now += PRESENCE_ONLINE_MS;
		await app.presence.touch('repo:codex', 'mcp');
		expect(events).toHaveLength(3);
		expect(events[2].agents[0].actor).toBe('repo:codex');
	});

	it('survives a restart on the same database', async () => {
		const first = await setup();
		await first.app.presence.touch('repo:codex', 'mcp');
		const second = await setup(first.db, first.time.now + 60_000);
		expect(second.app.presence.list()).toMatchObject([{ actor: 'repo:codex', transport: 'mcp' }]);
	});

	it('marks an agent online for MCP tools/list and REST reads', async () => {
		const { app, events } = await setup();
		await handleMcp(app, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'repo:codex');
		expect(app.presence.list()).toMatchObject([{ actor: 'repo:codex', transport: 'mcp' }]);
		expect(events).toHaveLength(1);

		await execute(app, operationsByName.get('list_projects')!, {}, { actor: 'repo:claude-code' });
		expect(
			app.presence
				.list()
				.map((a) => [a.actor, a.transport])
				.sort()
		).toEqual([
			['repo:claude-code', 'api'],
			['repo:codex', 'mcp']
		]);

		const agents = (await execute(
			app,
			operationsByName.get('list_agents')!,
			{},
			{ actor: 'repo:codex' }
		)) as { actor: string; status: string }[];
		expect(agents.every((a) => a.status === 'online')).toBe(true);
	});
});
