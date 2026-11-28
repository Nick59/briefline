import { describe, expect, it } from 'vitest';
import { createContainer } from '../../container.ts';
import { openDatabase } from '../../db/connection.ts';
import { testConfig } from '../../testing/app.ts';

function setup() {
	const app = createContainer(openDatabase(':memory:'), { config: testConfig() });
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	const spec = app.specs.createForProject('SHOP', { title: 'Plan', content: '# Plan' }, 'test');
	return { app, spec };
}

describe('shared specs', () => {
	it('shows only the title and content, and keeps the link until it is replaced', () => {
		const { app, spec } = setup();
		expect(app.specs.shareStatus(spec.id).token).toBeNull();
		const token = app.specs.share(spec.id, true).token!;
		expect(token).toMatch(/^[\w-]{24}$/);
		expect(app.specs.share(spec.id, true).token).toBe(token);
		expect(Object.keys(app.specs.shared(token)).sort()).toEqual([
			'content',
			'kind',
			'title',
			'updatedAt'
		]);
		app.specs.update(spec.id, { content: 'Changed' }, 'test');
		expect(app.specs.shared(token).content).toBe('Changed');

		const next = app.specs.share(spec.id, true, true).token!;
		expect(next).not.toBe(token);
		expect(() => app.specs.shared(token)).toThrow('was not found');
	});

	it('stops working when sharing is turned off or the spec is deleted', () => {
		const { app, spec } = setup();
		const first = app.specs.share(spec.id, true).token!;
		app.specs.share(spec.id, false);
		expect(() => app.specs.shared(first)).toThrow('was not found');
		const second = app.specs.share(spec.id, true).token!;
		app.specs.delete(spec.id, 'test');
		expect(() => app.specs.shared(second)).toThrow('was not found');
		expect(() => app.specs.share(spec.id, true)).toThrow('was not found');
	});
});
