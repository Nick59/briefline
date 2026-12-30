import { expect, it } from 'vitest';
import { ownedTeam, testApp } from '../../testing/app.ts';

it('resolves each duplicate key within its team or by ID', async () => {
	const { app, as, user } = await testApp();
	const team = await ownedTeam(app, user, 'Acme Studio!');
	const first = await app.projects.create({ name: 'First', key: 'AB' }, user.name);
	const second = await app.projects.create(
		{ name: 'Second', key: 'AB', teamId: team.id },
		user.name
	);
	const plan = { title: 'Release', tasks: [{ title: 'Build' }] };
	const firstEpic = await app.epics.create(first.id, plan, user.name);
	const secondEpic = await app.epics.create(second.id, plan, user.name);
	const firstTask = firstEpic.tasks[0];
	const secondTask = secondEpic.tasks[0];
	expect(second.teamSlug).toBe('acme-studio');
	expect(secondEpic.project.teamSlug).toBe(second.teamSlug);
	expect(firstEpic.key).toBe(secondEpic.key);
	expect(firstTask.key).toBe(secondTask.key);

	const multiTeam = (await app.users.viewerOf(user.userId))!;
	await as(multiTeam, async () => {
		await expect(app.projects.get('AB')).rejects.toMatchObject({ status: 409 });
		await expect(app.epics.detail(firstEpic.key)).rejects.toMatchObject({ status: 409 });
		await expect(app.tasks.detail(firstTask.key)).rejects.toMatchObject({ status: 409 });
		await expect(app.projects.get('acme-studio/ab')).resolves.toMatchObject({ id: second.id });
		await expect(app.epics.detail(`acme-studio/${secondEpic.key}`)).resolves.toMatchObject({
			id: secondEpic.id
		});
		await expect(app.tasks.detail(`acme-studio/${secondTask.key}`)).resolves.toMatchObject({
			id: secondTask.id,
			project: { teamSlug: second.teamSlug }
		});
		await expect(app.projects.get(first.id)).resolves.toMatchObject({ id: first.id });
		await expect(app.epics.detail(firstEpic.id)).resolves.toMatchObject({ id: firstEpic.id });
		await expect(app.tasks.detail(firstTask.id)).resolves.toMatchObject({ id: firstTask.id });
	});

	await as(user, async () => {
		await expect(app.projects.get('AB')).resolves.toMatchObject({ id: first.id });
		await expect(app.epics.detail(firstEpic.key)).resolves.toMatchObject({ id: firstEpic.id });
		await expect(app.tasks.detail(firstTask.key)).resolves.toMatchObject({ id: firstTask.id });
		await expect(app.projects.get('acme-studio/AB')).rejects.toMatchObject({ status: 404 });
		await expect(app.epics.detail(`acme-studio/${secondEpic.key}`)).rejects.toMatchObject({
			status: 404
		});
		await expect(app.tasks.detail(`acme-studio/${secondTask.key}`)).rejects.toMatchObject({
			status: 404
		});
	});
});

it('rejects duplicate project creation and moves within a team', async () => {
	const { app, user } = await testApp();
	const team = await ownedTeam(app, user, 'Acme');
	const first = await app.projects.create({ name: 'First', key: 'AB' }, user.name);
	const data = { name: 'Second', key: 'AB', teamId: team.id };
	const second = await app.projects.create(data, user.name);
	await expect(app.projects.create(data, user.name)).rejects.toMatchObject({ status: 409 });
	await expect(app.teams.moveProject(first.id, team.id)).rejects.toMatchObject({ status: 409 });
	await expect(app.projects.get(first.id)).resolves.toMatchObject({ teamSlug: first.teamSlug });
	await expect(app.projects.get(second.id)).resolves.toMatchObject({ teamSlug: second.teamSlug });
});

it('uses distinct team slugs and keeps them stable when a team is renamed', async () => {
	const { app, user } = await testApp();
	const first = await ownedTeam(app, user, 'Acme Studio!');
	const second = await ownedTeam(app, user, 'ACME STUDIO');
	const project = await app.projects.create(
		{ name: 'Delivery', key: 'AB', teamId: first.id },
		user.name
	);
	await app.teams.rename(first.id, 'Acme Research');
	expect(first.slug).toBe('acme-studio');
	expect(second.slug).toMatch(/^acme-studio-[0-9a-f]{8}$/);
	await expect(app.projects.get(`${first.slug}/AB`)).resolves.toMatchObject({
		id: project.id,
		teamSlug: first.slug
	});
});
