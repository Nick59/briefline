import { describe, expect, it } from 'vitest';
import { runAs } from '../../core/viewer.ts';
import {
	connectProject,
	joinTeam,
	newUser,
	ownedTeam,
	teamIdOf,
	testApp
} from '../../testing/app.ts';

async function setup() {
	const ctx = await testApp({}, () => new Response('{}'));
	const team = await ownedTeam(ctx.app, ctx.user, 'Acme');
	const connection = await ctx.app.connections.create({
		teamId: team.id,
		name: 'Tracker',
		provider: 'dry-run'
	});
	return { ...ctx, team, connection };
}

describe('team ticketing', () => {
	it('is configured, read and cleared by the owner', async () => {
		const { app, team, connection } = await setup();
		expect(await app.teamTicketing.get(team.id)).toMatchObject({ connectionId: null });
		await app.teamTicketing.configure(team.id, { connectionId: connection.id, autoPull: true });
		expect(await app.teamTicketing.get(team.id)).toMatchObject({
			connectionId: connection.id,
			provider: 'dry-run',
			autoPull: true,
			pullMinutes: 10
		});
		await app.teamTicketing.clear(team.id);
		expect(await app.teamTicketing.get(team.id)).toMatchObject({ connectionId: null });
	});

	it('is configurable for the personal team', async () => {
		const { app, user } = await setup();
		const personal = user.teamIds[0];
		const connection = await app.connections.create({
			teamId: personal,
			name: 'Mine',
			provider: 'dry-run'
		});
		await app.teamTicketing.configure(personal, { connectionId: connection.id });
		expect((await app.teamTicketing.get(personal)).connectionId).toBe(connection.id);
	});

	it('lets a member read it and refuses a member who is not the owner to change it', async () => {
		const { app, mailer, user, team, connection } = await setup();
		await app.teamTicketing.configure(team.id, { connectionId: connection.id });
		const bob = await newUser(app, 'Bob');
		await joinTeam(app, mailer, user, team.id, bob);
		const member = (await app.users.viewerOf(bob.userId))!;
		await runAs(member, async () => {
			expect((await app.teamTicketing.get(team.id)).connectionId).toBe(connection.id);
			await expect(
				app.teamTicketing.configure(team.id, { connectionId: connection.id })
			).rejects.toMatchObject({ status: 403 });
			await expect(app.teamTicketing.clear(team.id)).rejects.toMatchObject({ status: 403 });
		});
	});

	it('refuses a connection of another team', async () => {
		const { app, user, team } = await setup();
		const personal = await app.connections.create({
			teamId: user.teamIds[0],
			name: 'Mine',
			provider: 'dry-run'
		});
		await expect(
			app.teamTicketing.configure(team.id, { connectionId: personal.id })
		).rejects.toMatchObject({ status: 400 });
	});

	it('syncs a task through the connection of its own team', async () => {
		const { app, calls, team } = await setup();
		await app.projects.create({ key: 'MIN', name: 'Mine' }, 'test');
		await app.projects.create({ key: 'ACM', name: 'Acme', teamId: team.id }, 'test');
		await connectProject(app, 'MIN', 'github', { repo: 'mine/repo' });
		await connectProject(app, 'ACM', 'github', { repo: 'acme/repo' });
		for (const key of ['MIN', 'ACM']) {
			const epic = await app.epics.create(key, { title: 'E', tasks: [{ title: 'T' }] }, 'test');
			await app.epics.approveSpecs(epic.id, 'dashboard');
			await app.epics.update(epic.id, { externalRef: { provider: 'github', key: '#1' } }, 'test');
		}
		await app.ticketing.idle();
		calls.length = 0;
		await app.tasks.setStage('ACM-1', { stage: 'dev', status: 'in_progress' }, 'claude');
		await app.ticketing.idle();
		expect(calls.length).toBeGreaterThan(0);
		expect(calls.every((c) => c.url.includes('/repos/acme/repo/'))).toBe(true);
		expect(await teamIdOf(app, 'ACM')).toBe(team.id);
	});
});
