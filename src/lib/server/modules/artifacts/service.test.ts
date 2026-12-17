import { describe, expect, it } from 'vitest';
import { runAs } from '../../core/viewer.ts';
import { newUser, testApp } from '../../testing/app.ts';
import { MAX_DOC_BYTES, MAX_DOCS_PER_ARTIFACT } from './constants.ts';

async function setup() {
	const ctx = await testApp();
	const { app } = ctx;
	await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	const artifact = await app.specs.createForProject(
		'SHOP',
		{ title: 'Tracker', kind: 'artifact', content: '<h1>hi</h1>' },
		'test'
	);
	const note = await app.specs.createForProject('SHOP', { title: 'Plan', content: 'x' }, 'test');
	return { ...ctx, artifact, note };
}

describe('artifact data', () => {
	it('stores, replaces, lists and deletes documents of an artifact', async () => {
		const { app, artifact } = await setup();
		await app.artifacts.set(artifact.id, 'todos', 'a', { done: false });
		await app.artifacts.set(artifact.id, 'todos', 'a', { done: true });
		await app.artifacts.set(artifact.id, 'todos', 'b', [1, 2]);
		await app.artifacts.set(artifact.id, 'other', 'a', 'x');

		expect((await app.artifacts.get(artifact.id, 'todos', 'a')).data).toEqual({ done: true });
		expect((await app.artifacts.get(artifact.id, 'other', 'a')).data).toBe('x');
		expect((await app.artifacts.list(artifact.id, 'todos')).map((d) => d.id)).toEqual(['a', 'b']);

		await app.artifacts.delete(artifact.id, 'todos', 'a');
		await expect(app.artifacts.get(artifact.id, 'todos', 'a')).rejects.toThrow(/not found/);
		await expect(app.artifacts.delete(artifact.id, 'todos', 'a')).rejects.toThrow(/not found/);
	});

	it('refuses a spec that is not an artifact and oversized documents', async () => {
		const { app, artifact, note } = await setup();
		await expect(app.artifacts.set(note.id, 'c', 'd', 1)).rejects.toThrow(/not an artifact/);
		await expect(
			app.artifacts.set(artifact.id, 'c', 'd', 'x'.repeat(MAX_DOC_BYTES))
		).rejects.toThrow(/limited/);
	});

	it('refuses a NUL character and a name outside the allowed characters', async () => {
		const { app, artifact } = await setup();
		await expect(app.artifacts.set(artifact.id, 'c', 'd', 'a\u0000b')).rejects.toMatchObject({
			status: 400
		});
		for (const name of ['a/b', '', 'x'.repeat(101)]) {
			await expect(app.artifacts.set(artifact.id, name, 'd', 1)).rejects.toMatchObject({
				name: 'ZodError'
			});
			await expect(app.artifacts.get(artifact.id, 'c', name)).rejects.toMatchObject({
				name: 'ZodError'
			});
		}
	});

	it('limits the documents of an artifact but still lets one be replaced', async () => {
		const { app, artifact } = await setup();
		await app.db.executor.query(
			`INSERT INTO artifact_docs (spec_id, collection, doc_id, data, updated_at)
			 SELECT $1, 'c', 'd' || n, '1'::jsonb, 't' FROM generate_series(1, $2) AS n`,
			[artifact.id, MAX_DOCS_PER_ARTIFACT]
		);
		await expect(app.artifacts.set(artifact.id, 'c', 'new', 1)).rejects.toMatchObject({
			status: 409
		});
		await expect(app.artifacts.set(artifact.id, 'c', 'd1', 2)).resolves.toMatchObject({ data: 2 });
	});

	it('deletes the documents with the artifact', async () => {
		const { app, artifact } = await setup();
		await app.artifacts.set(artifact.id, 'c', 'd', 1);
		await app.specs.delete(artifact.id, 'test');
		const { rows } = await app.db.executor.query('SELECT COUNT(*) AS n FROM artifact_docs', []);
		expect(Number((rows[0] as { n: unknown }).n)).toBe(0);
	});

	it('hides the artifact of another team', async () => {
		const { app, artifact } = await setup();
		const bob = await newUser(app, 'Bob');
		await app.artifacts.set(artifact.id, 'c', 'd', 1);
		await runAs(bob, async () => {
			await expect(app.artifacts.get(artifact.id, 'c', 'd')).rejects.toMatchObject({
				status: 404
			});
			await expect(app.artifacts.set(artifact.id, 'c', 'd', 2)).rejects.toMatchObject({
				status: 404
			});
		});
	});
});
