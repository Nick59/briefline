import { describe, expect, it, vi } from 'vitest';
import type { Container } from '../container.ts';
import { liveState } from '../live.ts';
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
});
