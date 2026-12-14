import { describe, expect, it } from 'vitest';
import { EventBus, type DomainEvent } from './events.ts';
import { runWithTransport } from './operation-context.ts';

const base: DomainEvent = {
	type: 'spec.created',
	projectId: 'p',
	epicId: null,
	taskId: null,
	actor: 'a',
	data: { title: 't' }
};

describe('EventBus transport', () => {
	it('tags events emitted inside an operation, including async work', async () => {
		const bus = new EventBus();
		const seen: (string | undefined)[] = [];
		bus.subscribe((e) => {
			seen.push(e.transport);
		});
		await runWithTransport('mcp', async () => {
			await bus.emit(base);
			await Promise.resolve();
			await bus.emit(base);
		});
		await bus.emit(base);
		expect(seen).toEqual(['mcp', 'mcp', undefined]);
	});
});

describe('EventBus after-commit listeners', () => {
	it('defers them through the given function and runs the others at once', async () => {
		const deferred: (() => Promise<void> | void)[] = [];
		const bus = new EventBus({
			transaction: (fn) => fn(),
			afterCommit: async (fn) => {
				deferred.push(fn);
			}
		});
		const seen: string[] = [];
		bus.subscribe(() => {
			seen.push('now');
		});
		bus.subscribe(
			() => {
				seen.push('later');
			},
			{ afterCommit: true }
		);
		await bus.emit(base);
		expect(seen).toEqual(['now']);
		await deferred[0]();
		expect(seen).toEqual(['now', 'later']);
	});
});
