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
			task: {
				key: 'AA-1',
				title: 'One',
				projectKey: 'AA',
				teamSlug: (await app.projects.get('AA')).teamSlug
			}
		});
		expect(note).toMatchObject({ kind: 'text', text: 'hello', x: 256, y: 0 });
		const moved = await app.boards.update(note.id, { x: 5, y: 6, text: 'bye' });
		expect(moved).toMatchObject({ x: 5, y: 6, text: 'bye' });
		await expect(app.boards.update(first.id, { text: 'no' })).rejects.toMatchObject({
			status: 400
		});
		await app.boards.remove(note.id);
		expect((await app.boards.get()).items.map((i) => i.id)).toEqual([first.id]);
	});

	it('stacks notes and pinned tasks in their own columns', async () => {
		const { app } = await setup();
		const one = await app.boards.addNote({ text: 'one' });
		const two = await app.boards.addNote({ text: 'two' });
		const task = await app.boards.pinTask('AA-1');
		const next = await app.boards.pinTask('AA-2');
		expect([one, two].map(({ x, y }) => ({ x, y }))).toEqual([
			{ x: 256, y: 0 },
			{ x: 256, y: 136 }
		]);
		expect([task, next].map(({ x, y }) => ({ x, y }))).toEqual([
			{ x: 0, y: 0 },
			{ x: 0, y: 112 }
		]);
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

	it('pins a task to the board of any team the user is in', async () => {
		const { app, ada, as, team } = await setup();
		expect(await app.boards.pinTask('AA-1', team)).toMatchObject({ kind: 'task' });
		const other = await app.teams.create('Other');
		// The viewer is rebuilt from live membership, as on every request.
		const refreshed = (await app.users.viewerOf(ada.userId))!;
		await as(refreshed, async () => {
			const pinned = await app.boards.pinTask('AA-1', other.id);
			expect((await app.boards.get(other.id)).items.map((i) => i.id)).toEqual([pinned.id]);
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
		const pinned = await run('add_board_item', { kind: 'task', task: 'AA-1' });
		await run('add_board_item', { kind: 'note', text: 'n' });
		await run('add_board_item', { kind: 'stamp', label: 'Blocked', color: 'red', size: 'l' });
		expect((await run('get_board', {})).items).toHaveLength(3);
		await run('remove_board_item', { item: pinned.id });
		expect((await run('get_board', {})).items).toHaveLength(2);
	});

	it('refuses a missing or foreign field for the kind of board item', async () => {
		const { app } = await setup();
		const add = (input: object) =>
			execute(app, operationsByName.get('add_board_item')!, input, { actor: 'repo:agent' });
		const refused = { status: 400 };
		await expect(add({ kind: 'task' })).rejects.toMatchObject(refused);
		await expect(add({ kind: 'task', task: 'AA-1', text: 'x' })).rejects.toMatchObject(refused);
		await expect(add({ kind: 'note', text: 'x', task: 'AA-1' })).rejects.toMatchObject(refused);
		await expect(add({ kind: 'stamp', label: 'Blocked' })).rejects.toMatchObject(refused);
		await expect(add({ kind: 'stamp', label: 'B', color: 'red', text: 'x' })).rejects.toMatchObject(
			refused
		);
		expect((await app.boards.get()).items).toHaveLength(0);
	});

	it('adds a stamp and refuses a bad color, an empty label and a long label', async () => {
		const { app } = await setup();
		expect(
			await app.boards.addStamp({ label: ' Blocked ', color: 'red', x: 1, y: 2 })
		).toMatchObject({
			kind: 'stamp',
			text: 'Blocked',
			color: 'red',
			x: 1,
			y: 2,
			task: null
		});
		await expect(app.boards.addStamp({ label: 'x', color: 'pink' as never })).rejects.toThrow();
		await expect(app.boards.addStamp({ label: '  ', color: 'red' })).rejects.toThrow();
		await expect(app.boards.addStamp({ label: 'a'.repeat(33), color: 'red' })).rejects.toThrow();
		await app.boards.addStamp({ label: 'a'.repeat(32), color: 'red' });
	});

	it('updates a stamp label and color and refuses a color on a note', async () => {
		const { app } = await setup();
		const stamp = await app.boards.addStamp({ label: 'Tests', color: 'blue' });
		expect(await app.boards.update(stamp.id, { text: 'Done', color: 'green' })).toMatchObject({
			text: 'Done',
			color: 'green'
		});
		await expect(app.boards.update(stamp.id, { color: 'nope' as never })).rejects.toThrow();
		const note = await app.boards.addNote({ text: 'hi' });
		await expect(app.boards.update(note.id, { color: 'red' })).rejects.toMatchObject({
			status: 400
		});
		expect(note.color).toBeNull();
	});

	it('resizes notes and tasks, refuses stamps and out-of-range sizes', async () => {
		const { app } = await setup();
		const note = await app.boards.addNote({ text: 'hi' });
		expect(note).toMatchObject({ width: null, height: null });
		const sized = await app.boards.update(note.id, { width: 300, height: 90 });
		expect(sized).toMatchObject({ width: 300, height: 90 });
		expect((await app.boards.get()).items[0]).toMatchObject({ width: 300, height: 90 });
		expect(await app.boards.update(note.id, { x: 1 })).toMatchObject({ width: 300, height: 90 });
		const stamp = await app.boards.addStamp({ label: 'Tests', color: 'blue' });
		await expect(app.boards.update(stamp.id, { width: 200 })).rejects.toMatchObject({
			status: 400
		});
		await expect(app.boards.update(note.id, { width: 100 })).rejects.toThrow();
		await expect(app.boards.update(note.id, { height: 5000 })).rejects.toThrow();
		const next = await app.boards.addNote({ text: 'next' });
		expect(next.y).toBe(90 + 16);
	});

	it('cleans into an empty version and keeps the old items readable', async () => {
		const { app } = await setup();
		const old = await app.boards.addNote({ text: 'old' });
		const fresh = await app.boards.clean();
		expect(fresh).toMatchObject({ version: 2, current: 2, items: [] });
		expect(fresh.versions.map((v) => v.number)).toEqual([1, 2]);
		expect(fresh.versions[0].createdAt).toBeNull();
		expect(fresh.versions[1].createdAt).toEqual(expect.any(String));
		const v1 = await app.boards.get('personal', 1);
		expect(v1).toMatchObject({ version: 1, current: 2 });
		expect(v1.items.map((i) => i.id)).toEqual([old.id]);
		await expect(app.boards.get('personal', 3)).rejects.toMatchObject({ status: 404 });
	});

	it('refuses writes to an old version', async () => {
		const { app } = await setup();
		const old = await app.boards.addNote({ text: 'old' });
		await app.boards.clean();
		await expect(app.boards.update(old.id, { x: 1 })).rejects.toMatchObject({ status: 409 });
		await expect(app.boards.update(old.id, { width: 200 })).rejects.toMatchObject({
			status: 409
		});
		await expect(app.boards.remove(old.id)).rejects.toMatchObject({ status: 409 });
		const added = await app.boards.addStamp({ label: 'Tests', color: 'blue' });
		expect((await app.boards.get()).items.map((i) => i.id)).toEqual([added.id]);
	});

	it('pins the same task in v1 and in v2', async () => {
		const { app } = await setup();
		const first = await app.boards.pinTask('AA-1');
		await app.boards.clean();
		const second = await app.boards.pinTask('AA-1');
		expect(second.id).not.toBe(first.id);
		expect(await app.boards.pinTask('AA-1')).toEqual(second);
		expect((await app.boards.get('personal', 1)).items.map((i) => i.id)).toEqual([first.id]);
	});

	it('refuses a non-member cleaning a team board', async () => {
		const { app, bob, as, team } = await setup();
		await as(bob, async () => {
			await expect(app.boards.clean(team)).rejects.toMatchObject({ status: 404 });
		});
		expect((await app.boards.get(team)).current).toBe(1);
	});

	it('keeps saved stamps for each user, once, and forgets them', async () => {
		const { app, ada, bob, as } = await setup();
		const blocked = { label: ' Blocked ', color: 'red' } as const;
		await app.boards.saveStamp(blocked);
		await app.boards.saveStamp(blocked);
		await app.boards.saveStamp({ label: 'Later', color: 'blue' });
		expect(await app.boards.stamps()).toEqual([
			{ label: 'Blocked', color: 'red' },
			{ label: 'Later', color: 'blue' }
		]);
		expect(await as(bob, () => app.boards.stamps())).toEqual([]);
		await as(bob, () => app.boards.forgetStamp({ label: 'Blocked', color: 'red' }));
		await app.boards.forgetStamp({ label: 'Blocked', color: 'red' });
		await app.boards.forgetStamp({ label: 'Blocked', color: 'red' });
		expect(await as(ada, () => app.boards.stamps())).toEqual([{ label: 'Later', color: 'blue' }]);
	});

	it('refuses an invalid saved stamp', async () => {
		const { app } = await setup();
		await expect(app.boards.saveStamp({ label: '  ', color: 'red' })).rejects.toThrow();
		await expect(
			app.boards.saveStamp({ label: 'X', color: 'pink' as unknown as 'red' })
		).rejects.toThrow();
		expect(await app.boards.stamps()).toEqual([]);
	});

	it('remembers one view per user and board', async () => {
		const { app, ada, bob, as, team } = await setup();
		await app.boards.saveView({ x: 1, y: 2, zoom: 1 });
		await app.boards.saveView({ x: 3, y: 4, zoom: 2 });
		await app.boards.saveView({ x: 9, y: 9, zoom: 0.5 }, team);
		expect(await app.boards.views()).toEqual({
			personal: { x: 3, y: 4, zoom: 2 },
			[team]: { x: 9, y: 9, zoom: 0.5 }
		});
		await app.boards.saveView({ x: 7, y: 7, zoom: 1 }, team);
		expect((await as(ada, () => app.boards.views()))[team]).toEqual({ x: 7, y: 7, zoom: 1 });
		expect(await as(bob, () => app.boards.views())).toEqual({});
	});

	it('refuses a view of a foreign team or with a bad zoom', async () => {
		const { app, bob } = await setup();
		await expect(
			app.boards.saveView({ x: 0, y: 0, zoom: 1 }, bob.teamIds[0])
		).rejects.toMatchObject({ status: 404 });
		for (const zoom of [0, -1, 5, Infinity])
			await expect(app.boards.saveView({ x: 0, y: 0, zoom })).rejects.toThrow();
		expect(await app.boards.views()).toEqual({});
	});

	it('gives a stamp a size, none by default, and refuses one on a note', async () => {
		const { app } = await setup();
		const plain = await app.boards.addStamp({ label: 'A', color: 'red' });
		const big = await app.boards.addStamp({ label: 'B', color: 'blue', size: 'xl' });
		expect([plain.size, big.size]).toEqual([null, 'xl']);
		expect((await app.boards.update(plain.id, { size: 's' })).size).toBe('s');
		const note = await app.boards.addNote({ text: 'hi' });
		await expect(app.boards.update(note.id, { size: 'l' })).rejects.toMatchObject({ status: 400 });
		await expect(
			app.boards.addStamp({ label: 'C', color: 'red', size: 'huge' as unknown as 's' })
		).rejects.toThrow();
	});
});
