import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../core/events.ts';
import { formatSse, toLiveEvent } from './live.ts';

const event: DomainEvent = {
	type: 'task.stage_changed',
	projectId: 'p1',
	epicId: 'e1',
	taskId: 't1',
	actor: 'claude-code',
	transport: 'mcp',
	data: { key: 'PRJ-12', title: 'Fix login', stage: 'test', from: 'todo', to: 'in_progress' }
};
const none = async () => null;
const at = new Date('2026-01-01T00:00:00Z');

describe('toLiveEvent', () => {
	it('serializes an event of the project', async () => {
		expect(await toLiveEvent(event, 'p1', none, at)).toMatchObject({
			type: 'task.stage_changed',
			transport: 'mcp',
			actor: 'claude-code',
			taskId: 't1',
			key: 'PRJ-12',
			title: 'Fix login',
			message: 'Moved PRJ-12 to Tests · In progress',
			at: '2026-01-01T00:00:00.000Z'
		});
	});

	it('shows the external key and keeps the internal one', async () => {
		const live = (await toLiveEvent(event, 'p1', async () => 'SOFT1-693', at))!;
		expect(live).toMatchObject({
			key: 'SOFT1-693',
			internalKey: 'PRJ-12',
			message: 'Moved SOFT1-693 to Tests · In progress'
		});
		expect(await toLiveEvent(event, 'p1', none, at)).toMatchObject({
			key: 'PRJ-12',
			internalKey: 'PRJ-12'
		});
	});

	it('drops events of other projects', async () => {
		expect(await toLiveEvent(event, 'p2', none, at)).toBeNull();
	});

	it('reports a missing transport as null and a spec without key', async () => {
		const spec: DomainEvent = {
			type: 'spec.created',
			projectId: 'p1',
			epicId: 'e1',
			taskId: null,
			actor: 'dashboard',
			data: { title: 'Plan' }
		};
		expect(await toLiveEvent(spec, 'p1', none, at)).toMatchObject({
			transport: null,
			key: null,
			title: 'Plan'
		});
	});

	it('frames an event for server-sent events', async () => {
		const out = formatSse((await toLiveEvent(event, 'p1', none, at))!);
		expect(out.startsWith('data: {')).toBe(true);
		expect(out.endsWith('\n\n')).toBe(true);
	});
});
