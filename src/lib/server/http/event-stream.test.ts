import { describe, expect, it, vi } from 'vitest';
import type { Container } from '../container.ts';
import { liveState } from '../live.ts';
import { Db } from '../db/connection.ts';
import { newUser, testApp } from '../testing/app.ts';

let current: Container;
vi.mock('../runtime.ts', () => ({ app: () => current }));

const { liveEventStream } = await import('./event-stream.ts');

async function open(
	app: Container,
	as: <T>(viewer: Awaited<ReturnType<typeof newUser>>, fn: () => T) => T,
	viewer: Awaited<ReturnType<typeof newUser>>,
	projectId: string | null = null
) {
	current = app;
	const controller = new AbortController();
	const response = await as(viewer, () =>
		liveEventStream(new Request('http://x/events', { signal: controller.signal }), projectId)
	);
	const reader = response.body!.getReader();
	const decoder = new TextDecoder();
	const read = async () => decoder.decode((await reader.read()).value);
	return { read, close: () => controller.abort() };
}

/** What installContainer wires in production. */
function relay(app: Container) {
	app.events.subscribe((event) => liveState().bus.emit(event), { afterCommit: true });
	app.teams.subscribe(() => liveState().memberships.forEach((listener) => listener()));
}

describe('live event stream', () => {
	it('delivers events of the viewer teams only', async () => {
		const { app, as, user: alice } = await testApp();
		const bob = await newUser(app, 'Bob');
		const mine = await app.projects.create({ key: 'AA', name: 'Alpha' }, 'Tester');
		const theirs = await as(bob, () => app.projects.create({ key: 'BB', name: 'Beta' }, 'Bob'));
		const stream = await open(app, as, bob);
		expect(await stream.read()).toContain(': connected');
		await stream.read();

		const emit = (projectId: string, name: string) =>
			liveState().bus.emit({
				type: 'project.updated',
				projectId,
				epicId: null,
				taskId: null,
				actor: 'x',
				data: { name }
			});
		await emit(mine.id, 'alice-secret');
		await emit(theirs.id, 'bob-visible');
		const chunk = await stream.read();
		expect(chunk).toContain('bob-visible');
		expect(chunk).not.toContain('alice-secret');
		stream.close();
		expect(alice.userId).not.toBe(bob.userId);
	});

	it('sends presence of the viewer own agents only', async () => {
		const { app, as, user: alice } = await testApp();
		const bob = await newUser(app, 'Bob');
		await as(alice, () => app.presence.touch('repo:alice-agent', 'mcp'));
		const stream = await open(app, as, bob);
		await stream.read();
		const presence = await stream.read();
		expect(presence).toContain('event: presence');
		expect(presence).not.toContain('alice-agent');
		stream.close();
	});

	it('stops delivering at once to a member who was removed from the team', async () => {
		const { app, as, user: owner } = await testApp();
		relay(app);
		const member = await newUser(app, 'Member');
		const team = await as(owner, () => app.teams.create('Crew'));
		const token = await as(owner, () => app.teams.createInvite(team.id));
		await as(member, () => app.teams.join(token));
		const fresh = (await app.users.viewerOf(member.userId))!;
		const host = (await app.users.viewerOf(owner.userId))!;
		const project = await as(host, () =>
			app.projects.create({ key: 'CR', name: 'Crew', teamId: team.id }, 'x')
		);
		const stream = await open(app, as, fresh);
		await stream.read();
		await stream.read();
		const update = (name: string) =>
			liveState().bus.emit({
				type: 'project.updated',
				projectId: project.id,
				epicId: null,
				taskId: null,
				actor: 'x',
				data: { name }
			});
		await update('before-removal');
		expect(await stream.read()).toContain('before-removal');

		await as(host, () => app.teams.removeMember(team.id, member.userId));
		await update('after-removal');
		await app.users.idle();
		const next = await Promise.race([
			stream.read(),
			new Promise<string>((resolve) => setTimeout(() => resolve('nothing'), 300))
		]);
		expect(next).toBe('nothing');
		stream.close();
	});

	it('holds an event queued before the membership refresh until the refresh lands', async () => {
		const { app, as, user: owner } = await testApp();
		const member = await newUser(app, 'Member');
		const team = await as(owner, () => app.teams.create('Crew'));
		const token = await as(owner, () => app.teams.createInvite(team.id));
		await as(member, () => app.teams.join(token));
		const fresh = (await app.users.viewerOf(member.userId))!;
		const host = (await app.users.viewerOf(owner.userId))!;
		const project = await as(host, () =>
			app.projects.create({ key: 'RC', name: 'Race', teamId: team.id }, 'x')
		);
		const stream = await open(app, as, fresh);
		await stream.read();
		await stream.read();
		await as(host, () => app.teams.removeMember(team.id, member.userId));
		void liveState().bus.emit({
			type: 'project.updated',
			projectId: project.id,
			epicId: null,
			taskId: null,
			actor: 'x',
			data: { name: 'late-event' }
		});
		await new Promise((resolve) => setImmediate(resolve));
		liveState().memberships.forEach((listener) => listener());
		const next = await Promise.race([
			stream.read(),
			new Promise<string>((resolve) => setTimeout(() => resolve('nothing'), 300))
		]);
		expect(next).toBe('nothing');
		stream.close();
	});

	it('does not add queries to a write for every open stream', async () => {
		const { app, as, user } = await testApp();
		relay(app);
		await app.projects.create({ key: 'QC', name: 'Count' }, 'x');
		const epic = await app.epics.create('QC', { title: 'E' }, 'x');
		const getter = Object.getOwnPropertyDescriptor(Db.prototype, 'executor')!.get!;
		let queries = 0;
		vi.spyOn(app.db, 'executor', 'get').mockImplementation(function (this: Db) {
			const executor = getter.call(this);
			return {
				query: (sql: string, values: unknown[]) => (queries++, executor.query(sql, values))
			};
		});
		const write = async (streams: Awaited<ReturnType<typeof open>>[], title: string) => {
			queries = 0;
			await app.tasks.create(epic.key, { title }, 'x');
			for (const stream of streams) {
				let seen = '';
				while (!seen.includes(title)) seen += await stream.read();
			}
			return queries;
		};
		const open1 = [await open(app, as, user)];
		await open1[0].read();
		await open1[0].read();
		await write(open1, 'warm up');
		const one = await write(open1, 'first');
		const many = [...open1];
		for (let i = 0; i < 7; i++) {
			const stream = await open(app, as, user);
			await stream.read();
			await stream.read();
			many.push(stream);
		}
		await write(many, 'second');
		expect(await write(many, 'third')).toBe(one);
		for (const stream of many) stream.close();
	});
});
