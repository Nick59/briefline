import { describe, expect, it } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations/index.ts';
import { runAs } from '../../core/viewer.ts';
import { newTeammate, newUser, testApp } from '../../testing/app.ts';

async function setup() {
	const ctx = await testApp();
	const { app, user: ada } = ctx;
	const bob = await newUser(app, 'Bob');
	const as = <T>(viewer: typeof ada, fn: () => Promise<T>) => runAs(viewer, fn);
	await app.projects.create({ key: 'AA', name: 'Alpha' }, 'seed');
	await app.epics.create(
		'AA',
		{ title: 'Epic', tasks: [{ title: 'One' }, { title: 'Two' }] },
		'seed'
	);
	return { ...ctx, ada, bob, as, team: ada.teamIds[0] };
}

describe('boards', () => {
	it('places items and returns the task key, title and stages', async () => {
		const { app } = await setup();
		const first = await app.boards.pinTask('AA-1');
		const note = await app.boards.addNote({ text: 'hello' });
		expect(first).toMatchObject({
			kind: 'task',
			x: 0,
			y: 0,
			task: { key: 'AA-1', title: 'One', projectKey: 'AA' }
		});
		expect(note).toMatchObject({ kind: 'text', text: 'hello', x: 40, y: 40 });
		const moved = await app.boards.update(note.id, { x: 5, y: 6, text: 'bye' });
		expect(moved).toMatchObject({ x: 5, y: 6, text: 'bye' });
		await expect(app.boards.update(first.id, { text: 'no' })).rejects.toMatchObject({
			status: 400
		});
		await app.boards.remove(note.id);
		expect((await app.boards.get()).items.map((i) => i.id)).toEqual([first.id]);
	});

	it('returns the existing item when a task is pinned twice', async () => {
		const { app } = await setup();
		const first = await app.boards.pinTask('AA-1');
		expect(await app.boards.pinTask('AA-1', 'personal', { x: 99 })).toEqual(first);
		expect((await app.boards.get()).items).toHaveLength(1);
	});

	it('refuses a board of a team the user is not in', async () => {
		const { app, bob, as, team } = await setup();
		await as(bob, async () => {
			await expect(app.boards.get(team)).rejects.toMatchObject({ status: 404 });
			await expect(app.boards.addNote({ text: 'x' }, team)).rejects.toMatchObject({ status: 404 });
		});
	});

	it('keeps personal items private and shares team items with members', async () => {
		const { app, ada, bob, as, team } = await setup();
		const mine = await app.boards.addNote({ text: 'mine' });
		const shared = await app.boards.addNote({ text: 'shared' }, team);
		const mate = await newTeammate(app, ada, 'Cy');
		await as(bob, async () => {
			await expect(app.boards.update(mine.id, { x: 1 })).rejects.toMatchObject({ status: 404 });
			await expect(app.boards.remove(mine.id)).rejects.toMatchObject({ status: 404 });
			await expect(app.boards.update(shared.id, { x: 1 })).rejects.toMatchObject({ status: 404 });
		});
		await as(mate, async () => {
			expect((await app.boards.get(team)).items.map((i) => i.id)).toEqual([shared.id]);
			expect((await app.boards.get()).items).toEqual([]);
			await app.boards.update(shared.id, { x: 3 });
		});
		expect((await app.boards.get()).items.map((i) => i.id)).toEqual([mine.id]);
	});

	it('pins to a team board only tasks of that team', async () => {
		const { app, ada, as, team } = await setup();
		expect(await app.boards.pinTask('AA-1', team)).toMatchObject({ kind: 'task' });
		const other = await app.teams.create('Other');
		// The viewer is rebuilt from live membership, as on every request.
		const refreshed = (await app.users.viewerOf(ada.userId))!;
		await as(refreshed, async () => {
			await expect(app.boards.pinTask('AA-1', other.id)).rejects.toMatchObject({ status: 400 });
		});
	});

	it('drops a pin when its task is deleted', async () => {
		const { app } = await setup();
		await app.boards.pinTask('AA-1');
		await app.boards.pinTask('AA-2');
		await app.tasks.delete('AA-1', 'seed');
		expect((await app.boards.get()).items.map((i) => i.task?.key)).toEqual(['AA-2']);
	});

	it('runs through the operations', async () => {
		const { app } = await setup();
		const run = (name: string, input: object) =>
			execute(app, operationsByName.get(name)!, input, { actor: 'repo:agent' }) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
		const pinned = await run('pin_task', { task: 'AA-1' });
		await run('add_board_note', { text: 'n' });
		expect((await run('get_board', {})).items).toHaveLength(2);
		await run('remove_board_item', { item: pinned.id });
		expect((await run('get_board', {})).items).toHaveLength(1);
	});
});
