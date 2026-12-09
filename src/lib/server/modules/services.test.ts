import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { ConflictError, InvalidInputError, NotFoundError } from '../core/errors.ts';
import { createContainer } from '../container.ts';
import { one, run } from '../db/connection.ts';
import { testDb } from '../testing/pglite.ts';
import { testApp, testConfig, useTestUser, type TestApp } from '../testing/app.ts';

async function withEpic() {
	const ctx = await testApp();
	await ctx.app.projects.create({ key: 'pma', name: 'PM' }, 'test');
	const epic = await ctx.app.epics.create(
		'PMA',
		{
			title: 'Launch',
			tasks: [{ title: 'API', specs: [{ title: 'API spec', content: '# API' }] }, { title: 'UI' }],
			specs: [{ title: 'Epic spec', content: 'Hello' }]
		},
		'agent'
	);
	await ctx.app.epics.approveSpecs(epic.id, 'dashboard');
	return { ...ctx, epic };
}

describe('activity paging', () => {
	it('pages newest first with a stable order and a total', async () => {
		const { app } = await withEpic();
		for (let i = 0; i < 12; i++) await app.tasks.create('PMA-E1', { title: `T${i}` }, 'test');
		const first = await app.activity.forEpic('PMA-E1');
		expect(first.items).toHaveLength(10);
		const second = await app.activity.forEpic('PMA-E1', { limit: 10, offset: 10 });
		expect(second.total).toBe(first.total);
		expect(second.items.length).toBe(first.total - 10);
		const ids = [...first.items, ...second.items].map((a) => a.id);
		expect(new Set(ids).size).toBe(first.total);
		const times = [...first.items, ...second.items].map((a) => a.createdAt);
		expect(times).toEqual([...times].sort().reverse());
		expect((await app.activity.forEpic('PMA-E1', { limit: 500 })).items.length).toBe(first.total);
		expect((await app.activity.forEpic('PMA-E1', { offset: 1000 })).items).toEqual([]);
	});
});

describe('projects', () => {
	it('normalizes keys and rejects duplicates', async () => {
		const { app } = await testApp();
		expect((await app.projects.create({ key: 'shop', name: 'Shop' }, 'test')).key).toBe('SHOP');
		await expect(app.projects.create({ key: 'SHOP', name: 'Other' }, 'test')).rejects.toThrow(
			ConflictError
		);
		await expect(app.projects.create({ key: '1', name: '' }, 'test')).rejects.toThrow(ZodError);
	});

	it('lets only one of two concurrent creates with the same key succeed', async () => {
		const { app } = await testApp();
		const results = await Promise.allSettled([
			app.projects.create({ key: 'SHOP', name: 'A' }, 'test'),
			app.projects.create({ key: 'SHOP', name: 'B' }, 'test')
		]);
		expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
	});

	it('finds a project by id or key', async () => {
		const { app } = await testApp();
		const project = await app.projects.create({ key: 'SHOP', name: 'Shop' }, 'test');
		expect((await app.projects.get('shop')).id).toBe(project.id);
		await expect(app.projects.get('nope')).rejects.toThrow(NotFoundError);
	});
});

describe('epics', () => {
	it('creates the whole plan in one call with sequential keys', async () => {
		const { epic } = await withEpic();
		expect(epic.key).toBe('PMA-E1');
		expect(epic.tasks.map((t) => t.key)).toEqual(['PMA-1', 'PMA-2']);
		expect(epic.specs.map((s) => [s.title, s.taskId === null])).toEqual([
			['Epic spec', true],
			['API spec', false]
		]);
	});

	it('rolls back everything when part of the plan is invalid', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
		await expect(
			app.epics.create(
				'PMA',
				{ title: 'Bad', tasks: [{ title: 'Fine' }, { title: 'X', priority: 'nope' as never }] },
				'test'
			)
		).rejects.toThrow(ZodError);
		expect(await app.epics.list('PMA')).toHaveLength(0);
	});
});

describe('tasks', () => {
	it('gives concurrent creates distinct keys and positions', async () => {
		const { app } = await withEpic();
		const created = await Promise.all(
			Array.from({ length: 8 }, (_, i) => app.tasks.create('PMA-E1', { title: `T${i}` }, 'test'))
		);
		expect(new Set(created.map((t) => t.key)).size).toBe(8);
		const positions = (await app.epics.detail('PMA-E1')).tasks.map((t) => t.position).sort();
		expect(positions).toEqual([...positions.keys()]);
	});

	describe('placement by priority', () => {
		async function setup(priorities: string[]) {
			const { app } = await testApp();
			await app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
			const epic = await app.epics.create('PMA', { title: 'E' }, 'test');
			for (const [i, priority] of priorities.entries()) {
				await app.tasks.create(
					epic.id,
					{ title: `${priority}${i}`, priority: priority as never },
					'test'
				);
			}
			return { app, epic };
		}
		const titles = async (app: Awaited<ReturnType<typeof setup>>['app'], epicId: string) =>
			(await app.epics.detail(epicId)).tasks.map((t) => t.title);

		it('places an urgent task above medium and low tasks', async () => {
			const { app, epic } = await setup(['medium', 'low']);
			await app.tasks.create(epic.id, { title: 'U', priority: 'urgent' }, 'test');
			expect(await titles(app, epic.id)).toEqual(['U', 'medium0', 'low1']);
		});

		it('appends a low task last', async () => {
			const { app, epic } = await setup(['high', 'medium']);
			await app.tasks.create(epic.id, { title: 'L', priority: 'low' }, 'test');
			expect(await titles(app, epic.id)).toEqual(['high0', 'medium1', 'L']);
		});

		it('keeps creation order within the same priority', async () => {
			const { app, epic } = await setup(['high', 'low']);
			await app.tasks.create(epic.id, { title: 'H2', priority: 'high' }, 'test');
			expect(await titles(app, epic.id)).toEqual(['high0', 'H2', 'low1']);
		});

		it('orders a create_epic batch by priority, then input order', async () => {
			const { app } = await testApp();
			await app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
			const epic = await app.epics.create(
				'PMA',
				{
					title: 'E',
					tasks: [
						{ title: 'a', priority: 'low' },
						{ title: 'b', priority: 'urgent' },
						{ title: 'c', priority: 'low' },
						{ title: 'd', priority: 'urgent' },
						{ title: 'e' }
					]
				},
				'test'
			);
			expect(epic.tasks.map((t) => t.title)).toEqual(['b', 'd', 'e', 'a', 'c']);
		});
	});

	it('moves a stage, logs it, and ignores no-op moves', async () => {
		const { app } = await withEpic();
		await app.tasks.setStage('PMA-1', { stage: 'dev', status: 'done' }, 'ci-bot');
		await app.tasks.setStage(
			'PMA-1',
			{ stage: 'test', status: 'done', note: 'All green' },
			'ci-bot'
		);
		await app.tasks.setStage('PMA-1', { stage: 'test', status: 'done' }, 'ci-bot');
		const moves = (await app.activity.forTask('PMA-1')).items.filter(
			(a) => a.action === 'task.stage_changed'
		);
		expect(moves).toHaveLength(2);
		expect(moves[0]).toMatchObject({
			actor: 'ci-bot',
			message: 'Moved PMA-1 to Tests · Done',
			data: { note: 'All green' }
		});
	});
});

describe('stage rules', () => {
	const stagesOf = async (app: Awaited<ReturnType<typeof withEpic>>['app'], key = 'PMA-1') =>
		(await app.tasks.get(key)).stages;

	it('refuses deploy until dev and test are done', async () => {
		const { app } = await withEpic();
		await app.tasks.setStage('PMA-1', { stage: 'dev', status: 'done' }, 'test');
		await expect(
			app.tasks.setStage('PMA-1', { stage: 'deploy', status: 'in_progress' }, 'test')
		).rejects.toThrow(InvalidInputError);
		await expect(app.tasks.update('PMA-1', { stages: { deploy: 'done' } }, 'test')).rejects.toThrow(
			InvalidInputError
		);
		await app.tasks.setStage('PMA-1', { stage: 'test', status: 'done' }, 'test');
		await app.tasks.setStage('PMA-1', { stage: 'deploy', status: 'in_progress' }, 'test');
		expect(await stagesOf(app)).toEqual({ dev: 'done', test: 'done', deploy: 'in_progress' });
	});

	it('resets test and deploy when dev goes back to todo, one event per changed stage', async () => {
		const { app } = await withEpic();
		await app.tasks.update(
			'PMA-1',
			{ stages: { dev: 'done', test: 'done', deploy: 'done' } },
			'test'
		);
		await app.tasks.setStage('PMA-1', { stage: 'dev', status: 'todo', note: 'redo' }, 'test');
		expect(await stagesOf(app)).toEqual({ dev: 'todo', test: 'todo', deploy: 'todo' });
		const moves = (await app.activity.forTask('PMA-1')).items
			.filter((a) => a.action === 'task.stage_changed')
			.slice(0, 3);
		expect(moves.map((m) => (m.data as { stage: string }).stage).sort()).toEqual([
			'deploy',
			'dev',
			'test'
		]);
		expect(moves.filter((m) => (m.data as { note?: string }).note === 'redo')).toHaveLength(1);
	});

	it('applies both rules in update', async () => {
		const { app } = await withEpic();
		await app.tasks.update(
			'PMA-1',
			{ stages: { dev: 'done', test: 'done', deploy: 'done' } },
			'test'
		);
		await app.tasks.update('PMA-1', { stages: { dev: 'todo' } }, 'test');
		expect(await stagesOf(app)).toEqual({ dev: 'todo', test: 'todo', deploy: 'todo' });
		await expect(
			app.tasks.update('PMA-1', { stages: { dev: 'done', deploy: 'in_progress' } }, 'test')
		).rejects.toThrow('finish test before deploy');
	});

	it('rejects in_progress on test while dev is not done', async () => {
		const { app } = await withEpic();
		await expect(
			app.tasks.setStage('PMA-1', { stage: 'test', status: 'in_progress' }, 'test')
		).rejects.toThrow('finish dev before test');
		expect(await stagesOf(app)).toEqual({ dev: 'todo', test: 'todo', deploy: 'todo' });
	});

	it('resets deploy to todo when test goes back to todo', async () => {
		const { app } = await withEpic();
		await app.tasks.update(
			'PMA-1',
			{ stages: { dev: 'done', test: 'done', deploy: 'done' } },
			'test'
		);
		await app.tasks.setStage('PMA-1', { stage: 'test', status: 'todo' }, 'test');
		expect(await stagesOf(app)).toEqual({ dev: 'done', test: 'todo', deploy: 'todo' });
	});
});

describe('stage rules on stored state', () => {
	const storeInvalidStages = async (app: Awaited<ReturnType<typeof withEpic>>['app']) =>
		await run(
			app.db,
			"UPDATE tasks SET dev_status = 'todo', test_status = 'in_progress' WHERE key = 'PMA-1'"
		);

	it('accepts an update that leaves the stages alone', async () => {
		const { app } = await withEpic();
		await storeInvalidStages(app);
		expect((await app.tasks.update('PMA-1', { title: 'Renamed' }, 'test')).title).toBe('Renamed');
		expect((await app.tasks.get('PMA-1')).stages).toEqual({
			dev: 'todo',
			test: 'in_progress',
			deploy: 'todo'
		});
	});

	it('still refuses a stage change that stays invalid', async () => {
		const { app } = await withEpic();
		await storeInvalidStages(app);
		await expect(app.tasks.update('PMA-1', { stages: { deploy: 'done' } }, 'test')).rejects.toThrow(
			InvalidInputError
		);
		await expect(app.tasks.update('PMA-1', { stages: { test: 'done' } }, 'test')).rejects.toThrow(
			InvalidInputError
		);
	});
});

describe('epic summary', () => {
	it('accepts a 6000-character summary', async () => {
		const { app, epic } = await withEpic();
		const summary = 'x'.repeat(6000);
		expect((await app.epics.update(epic.id, { summary }, 'test')).summary).toBe(summary);
	});
});

describe('specs', () => {
	it('keeps fields that a partial update leaves out', async () => {
		const { app, epic } = await withEpic();
		const spec = epic.specs.find((s) => s.title === 'Epic spec')!;
		expect((await app.specs.update(spec.id, { title: 'Renamed' }, 'test')).content).toBe('Hello');
		await app.projects.update('PMA', { description: 'Kept' }, 'test');
		expect((await app.projects.update('PMA', { name: 'Renamed' }, 'test')).description).toBe(
			'Kept'
		);
		await app.epics.update(epic.id, { summary: 'Kept' }, 'test');
		expect((await app.epics.update(epic.id, { title: 'T' }, 'test')).summary).toBe('Kept');
	});

	it('writes a human brief and clears it when the content changes', async () => {
		const { app, epic } = await withEpic();
		const specId = epic.specs.find((s) => s.title === 'Epic spec')!.id;
		const translated = await app.specs.translate(specId, 'test');
		expect(translated.brief?.source).toBe('heuristic');
		expect((await app.specs.update(specId, { title: 'Renamed' }, 'test')).brief).not.toBeNull();
		expect((await app.specs.update(specId, { content: 'Changed' }, 'test')).brief).toBeNull();
	});
});

describe('moving tasks on the board', () => {
	const order = async (app: TestApp, epicKey: string) =>
		(await app.epics.detail(epicKey)).tasks.map((t) => t.key);

	it('reorders within the epic', async () => {
		const { app, epic } = await withEpic();
		await app.tasks.create(epic.key, { title: 'Docs' }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-1', 'PMA-2', 'PMA-3']);
		await app.tasks.move('PMA-3', { beforeTask: 'PMA-1' }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-3', 'PMA-1', 'PMA-2']);
		await app.tasks.move('PMA-3', { beforeTask: null }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-1', 'PMA-2', 'PMA-3']);
		expect(
			(await app.activity.forEpic(epic.key)).items.some((a) => a.action === 'task.updated')
		).toBe(false);
	});

	const positions = async (app: TestApp, epicKey: string) =>
		(await app.epics.detail(epicKey)).tasks.map((t) => t.position);

	it('appends new tasks and moves a task up, down and to the end with dense positions', async () => {
		const { app, epic } = await withEpic();
		await app.tasks.create(epic.key, { title: 'Docs' }, 'test');
		await app.tasks.create(epic.key, { title: 'More' }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-1', 'PMA-2', 'PMA-3', 'PMA-4']);
		await app.tasks.move('PMA-4', { beforeTask: 'PMA-2' }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-1', 'PMA-4', 'PMA-2', 'PMA-3']);
		await app.tasks.move('PMA-1', { beforeTask: 'PMA-3' }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-4', 'PMA-2', 'PMA-1', 'PMA-3']);
		await app.tasks.move('PMA-4', { beforeTask: null }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-2', 'PMA-1', 'PMA-3', 'PMA-4']);
		expect(await positions(app, epic.key)).toEqual([0, 1, 2, 3]);
	});

	it('keeps the position when only the status changes', async () => {
		const { app, epic } = await withEpic();
		await app.tasks.create(epic.key, { title: 'Docs' }, 'test');
		const before = await positions(app, epic.key);
		await app.tasks.move('PMA-1', { stage: 'dev', status: 'done' }, 'test');
		await app.tasks.setStage('PMA-3', { stage: 'dev', status: 'done' }, 'test');
		await app.tasks.setStage('PMA-3', { stage: 'test', status: 'in_progress' }, 'test');
		expect(await order(app, epic.key)).toEqual(['PMA-1', 'PMA-2', 'PMA-3']);
		expect(await positions(app, epic.key)).toEqual(before);
	});

	it('changes column and position in one step', async () => {
		const { app, epic } = await withEpic();
		await app.tasks.setStage('PMA-2', { stage: 'dev', status: 'done' }, 'agent');
		const moved = await app.tasks.move(
			'PMA-2',
			{ stage: 'test', status: 'in_progress', beforeTask: 'PMA-1' },
			'agent'
		);
		expect(moved.stages.test).toBe('in_progress');
		expect(await order(app, epic.key)).toEqual(['PMA-2', 'PMA-1']);
		expect((await app.activity.forTask('PMA-2')).items[0].message).toBe(
			'Moved PMA-2 to Tests · In progress'
		);
	});

	it('rejects a half stage change and a task from another epic', async () => {
		const { app } = await withEpic();
		await expect(app.tasks.move('PMA-1', { stage: 'dev' }, 'test')).rejects.toThrow(
			InvalidInputError
		);
		const other = await app.epics.create(
			'PMA',
			{ title: 'Other', tasks: [{ title: 'Y' }] },
			'test'
		);
		await expect(
			app.tasks.move('PMA-1', { beforeTask: other.tasks[0].key }, 'test')
		).rejects.toThrow(InvalidInputError);
	});
});

describe('moving tasks between epics', () => {
	it('preserves completed stages and specs, recomputes both epics', async () => {
		const { app, epic } = await withEpic();
		await app.tasks.update(
			'PMA-1',
			{ stages: { dev: 'done', test: 'done', deploy: 'done' } },
			'test'
		);
		const target = await app.epics.create('PMA', { title: 'Destination' }, 'test');
		const moved = await app.tasks.move('PMA-1', { epic: target.id, beforeTask: null }, 'test');
		expect(moved).toMatchObject({
			epicId: target.id,
			key: 'PMA-1',
			stages: { dev: 'done', test: 'done', deploy: 'done' }
		});
		expect((await app.tasks.detail(moved.id)).specs).toHaveLength(1);
		expect((await app.epics.detail(epic.id)).specs.every((s) => s.taskId !== moved.id)).toBe(true);
		expect((await app.epics.detail(epic.id)).progress.status).toBe('todo');
		expect((await app.epics.detail(target.id)).progress).toMatchObject({
			status: 'done',
			percent: 100
		});
		await app.tasks.move('PMA-2', { epic: target.id, beforeTask: moved.id }, 'test');
		expect((await app.epics.detail(target.id)).tasks.map((t) => t.key)).toEqual(['PMA-2', 'PMA-1']);
		expect((await app.epics.detail(target.id)).progress.status).toBe('in_progress');
		expect((await app.epics.detail(epic.id)).tasks).toHaveLength(0);
	});
	it('compacts the source epic and inserts at the drop point in the target', async () => {
		const { app, epic } = await withEpic();
		await app.tasks.create(epic.key, { title: 'Docs' }, 'test');
		const target = await app.epics.create('PMA', { title: 'Destination' }, 'test');
		await app.tasks.create(target.key, { title: 'A' }, 'test');
		await app.tasks.create(target.key, { title: 'B' }, 'test');
		const [a, b] = (await app.epics.detail(target.key)).tasks;
		await app.tasks.move('PMA-1', { epic: target.id, beforeTask: b.key }, 'test');
		expect((await app.epics.detail(target.key)).tasks.map((t) => [t.key, t.position])).toEqual([
			[a.key, 0],
			['PMA-1', 1],
			[b.key, 2]
		]);
		expect((await app.epics.detail(epic.key)).tasks.map((t) => [t.key, t.position])).toEqual([
			['PMA-2', 0],
			['PMA-3', 1]
		]);
	});
	it('rejects other projects and invalid insertion targets without changing the task', async () => {
		const { app, epic } = await withEpic();
		await app.projects.create({ key: 'OTHER', name: 'Other' }, 'test');
		const elsewhere = await app.epics.create('OTHER', { title: 'Other' }, 'test');
		await expect(app.tasks.move('PMA-1', { epic: elsewhere.id }, 'test')).rejects.toThrow(
			InvalidInputError
		);
		const target = await app.epics.create('PMA', { title: 'Target' }, 'test');
		await expect(
			app.tasks.move('PMA-1', { epic: target.id, beforeTask: 'PMA-2' }, 'test')
		).rejects.toThrow(InvalidInputError);
		expect(await app.tasks.get('PMA-1')).toMatchObject({ epicId: epic.id });
	});
});

describe('spec versions', () => {
	it('keeps the previous content on each content change, newest first', async () => {
		const { app, epic } = await withEpic();
		const spec = (await app.specs.listForEpic(epic.id))[0];
		await app.specs.update(spec.id, { content: 'Two' }, 'test');
		await app.specs.update(spec.id, { content: 'Three' }, 'test');
		const versions = await app.specs.versions(spec.id);
		expect(versions.map((v) => [v.version, v.content, v.current])).toEqual([
			[3, 'Three', true],
			[2, 'Two', false],
			[1, 'Hello', false]
		]);
	});

	it('does not add a version for a title-only update', async () => {
		const { app, epic } = await withEpic();
		const spec = (await app.specs.listForEpic(epic.id))[0];
		await app.specs.update(spec.id, { title: 'Renamed' }, 'test');
		expect(await app.specs.versions(spec.id)).toHaveLength(1);
	});

	it('is removed with the spec', async () => {
		const db = await testDb();
		const app = createContainer(db, { config: testConfig(), env: {}, fetch });
		await useTestUser(app);
		await app.projects.create({ key: 'pma', name: 'PM' }, 'test');
		const epic = await app.epics.create(
			'PMA',
			{ title: 'L', specs: [{ title: 'S', content: 'One' }] },
			'a'
		);
		const spec = (await app.specs.listForEpic(epic.id))[0];
		await app.specs.update(spec.id, { content: 'Two' }, 'test');
		expect(await one(db, 'SELECT COUNT(*) AS n FROM spec_versions')).toEqual({ n: 1 });
		await app.specs.delete(spec.id, 'test');
		expect(await one(db, 'SELECT COUNT(*) AS n FROM spec_versions')).toEqual({ n: 0 });
		await expect(app.specs.versions(spec.id)).rejects.toThrow(NotFoundError);
	});
});

describe('archiving epics', () => {
	async function finish(app: Awaited<ReturnType<typeof withEpic>>['app'], task: string) {
		for (const stage of ['dev', 'test', 'deploy'] as const)
			await app.tasks.setStage(task, { stage, status: 'done' }, 'test');
	}

	it('archives only done epics and hides them from the default list', async () => {
		const { app, epic } = await withEpic();
		const empty = await app.epics.create('PMA', { title: 'Empty' }, 'test');
		const cancelledOnly = await app.epics.create(
			'PMA',
			{ title: 'Cancelled', tasks: [{ title: 'X' }] },
			'test'
		);
		await app.tasks.cancel(cancelledOnly.tasks[0].id, {}, 'test');
		const done = await app.epics.create('PMA', { title: 'Done', tasks: [{ title: 'D' }] }, 'test');
		await finish(app, done.tasks[0].id);
		await app.tasks.setStage(epic.tasks[0].id, { stage: 'dev', status: 'in_progress' }, 'test');

		const archived = await app.epics.archiveDone('PMA', 'test');
		expect(archived.map((e) => e.id)).toEqual([done.id]);
		expect((await app.epics.list('PMA')).map((e) => e.id)).toEqual([
			epic.id,
			empty.id,
			cancelledOnly.id
		]);
		expect((await app.epics.list('PMA', { archived: true })).map((e) => e.id)).toEqual([done.id]);
		expect((await app.epics.workToDo('PMA')).map((e) => e.id)).not.toContain(done.id);
		expect(await app.epics.archiveDone('PMA', 'test')).toEqual([]);
	});

	it('restores an archived epic with update archived: false', async () => {
		const { app } = await withEpic();
		const done = await app.epics.create('PMA', { title: 'Done', tasks: [{ title: 'D' }] }, 'test');
		await finish(app, done.tasks[0].id);
		await app.epics.archiveDone('PMA', 'test');
		expect((await app.epics.get(done.id)).archivedAt).not.toBeNull();
		await app.epics.update(done.id, { archived: false }, 'test');
		expect((await app.epics.get(done.id)).archivedAt).toBeNull();
		expect(await app.epics.list('PMA', { archived: true })).toEqual([]);
	});

	it('refuses to archive an epic with unfinished tasks unless forced, then cancels only those', async () => {
		const { app } = await withEpic();
		const target = await app.epics.create(
			'PMA',
			{ title: 'Mixed', tasks: [{ title: 'Done' }, { title: 'Open' }, { title: 'Dropped' }] },
			'test'
		);
		const [doneTask, openTask, dropped] = target.tasks;
		await finish(app, doneTask.id);
		await app.tasks.cancel(dropped.id, {}, 'test');
		await expect(app.epics.update(target.id, { archived: true }, 'test')).rejects.toThrow(
			expect.objectContaining({ status: 409, code: 'epic_has_open_tasks' })
		);
		expect((await app.epics.get(target.id)).archivedAt).toBeNull();

		await app.epics.update(target.id, { archived: true, force: true }, 'test');
		expect((await app.epics.get(target.id)).archivedAt).not.toBeNull();
		expect((await app.tasks.get(openTask.id)).cancelledAt).not.toBeNull();
		expect((await app.tasks.get(doneTask.id)).cancelledAt).toBeNull();
	});

	it('archives an epic without unfinished tasks without force', async () => {
		const { app } = await withEpic();
		const target = await app.epics.create(
			'PMA',
			{ title: 'Clean', tasks: [{ title: 'D' }] },
			'test'
		);
		await finish(app, target.tasks[0].id);
		await app.epics.update(target.id, { archived: true }, 'test');
		expect((await app.epics.get(target.id)).archivedAt).not.toBeNull();
	});
});
