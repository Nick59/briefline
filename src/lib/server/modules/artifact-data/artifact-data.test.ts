import { describe, expect, it } from 'vitest';
import { testApp } from '../../testing/app.ts';
import { MAX_DOC_BYTES } from './service.ts';

function setup() {
	const { app } = testApp();
	app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	const artifact = app.specs.createForProject(
		'SHOP',
		{ title: 'Tracker', kind: 'artifact', content: '<h1>hi</h1>' },
		'test'
	);
	const note = app.specs.createForProject('SHOP', { title: 'Plan', content: 'x' }, 'test');
	return { app, artifact, note };
}

describe('artifact data', () => {
	it('stores, replaces, lists and deletes documents of an artifact', () => {
		const { app, artifact } = setup();
		app.artifactData.set(artifact.id, 'todos', 'a', { done: false });
		app.artifactData.set(artifact.id, 'todos', 'a', { done: true });
		app.artifactData.set(artifact.id, 'todos', 'b', [1, 2]);
		app.artifactData.set(artifact.id, 'other', 'a', 'x');

		expect(app.artifactData.get(artifact.id, 'todos', 'a').data).toEqual({ done: true });
		expect(app.artifactData.list(artifact.id, 'todos').map((d) => d.id)).toEqual(['a', 'b']);

		app.artifactData.delete(artifact.id, 'todos', 'a');
		expect(() => app.artifactData.get(artifact.id, 'todos', 'a')).toThrow(/not found/);
		expect(() => app.artifactData.delete(artifact.id, 'todos', 'a')).toThrow(/not found/);
	});

	it('refuses a spec that is not an artifact and oversized documents', () => {
		const { app, artifact, note } = setup();
		expect(() => app.artifactData.set(note.id, 'c', 'd', 1)).toThrow(/not an artifact/);
		expect(() => app.artifactData.set(artifact.id, 'c', 'd', 'x'.repeat(MAX_DOC_BYTES))).toThrow(
			/limited/
		);
	});

	it('deletes the documents with the artifact', () => {
		const { app, artifact } = setup();
		app.artifactData.set(artifact.id, 'c', 'd', 1);
		app.specs.delete(artifact.id, 'test');
		const { n } = app.db.prepare('SELECT COUNT(*) AS n FROM artifact_docs').get() as { n: number };
		expect(n).toBe(0);
	});
});
