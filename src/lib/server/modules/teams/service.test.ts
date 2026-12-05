import { describe, expect, it, vi } from 'vitest';
import { TeamRepository } from './repository.ts';
import { runAs, type Viewer } from '../../core/viewer.ts';
import { connectProject, newUser, oauthLogin, testApp, viewerOfToken } from '../../testing/app.ts';
import { INVITE_TTL_MS } from './service.ts';

const time = { now: Date.parse('2026-03-01T10:00:00Z') };

async function setup() {
	const ctx = await testApp({}, undefined, {}, () => time.now);
	const { app } = ctx;
	const ada = ctx.user;
	const bob = await newUser(app, 'Bob');
	// Viewers are rebuilt from live membership, as they are on every request.
	const as = async <T>(who: Viewer, fn: () => Promise<T>) =>
		await runAs((await app.users.viewerOf(who.userId))!, fn);
	const team = await as(ada, () => app.teams.create('Acme'));
	const join = async (who: Viewer) => {
		const token = await as(ada, () => app.teams.createInvite(team.id));
		await as(who, () => app.teams.join(token));
	};
	return { ...ctx, ada, bob, team, as, join };
}

const rejects = (promise: Promise<unknown>, status: number) =>
	expect(promise).rejects.toMatchObject({ status });

describe('team ownership rules', () => {
	it('lets only the owner invite, remove, transfer, rename and delete', async () => {
		const { app, ada, bob, team, as, join } = await setup();
		await join(bob);
		await rejects(
			as(bob, () => app.teams.createInvite(team.id)),
			403
		);
		await rejects(
			as(bob, () => app.teams.removeMember(team.id, ada.userId)),
			403
		);
		await rejects(
			as(bob, () => app.teams.transfer(team.id, bob.userId)),
			403
		);
		await rejects(
			as(bob, () => app.teams.rename(team.id, 'Mine')),
			403
		);
		await rejects(
			as(bob, () => app.teams.delete(team.id)),
			403
		);
		await rejects(
			as(bob, () => app.teams.revokeInvite(team.id, 'x')),
			403
		);
	});

	it('hides a team from people who are not in it', async () => {
		const { app, bob, team, as } = await setup();
		await rejects(
			as(bob, () => app.teams.get(team.id)),
			404
		);
	});

	it('does not lock the team row for someone who is not in it', async () => {
		const { app, bob, team, as } = await setup();
		const lock = vi.spyOn(TeamRepository.prototype, 'lock');
		await rejects(
			as(bob, () => app.teams.rename(team.id, 'Mine')),
			404
		);
		expect(lock).not.toHaveBeenCalled();
		lock.mockRestore();
	});

	it('refuses the owner leaving, but lets a member leave', async () => {
		const { app, ada, bob, team, as, join } = await setup();
		await join(bob);
		await rejects(
			as(ada, () => app.teams.leave(team.id)),
			409
		);
		await as(bob, () => app.teams.leave(team.id));
		await rejects(
			as(bob, () => app.teams.get(team.id)),
			404
		);
	});

	it('transfers ownership in one step', async () => {
		const { app, ada, bob, team, as, join } = await setup();
		await join(bob);
		await as(ada, () => app.teams.transfer(team.id, bob.userId));
		const members = (await as(bob, () => app.teams.get(team.id))).members;
		expect(members.map((m) => [m.name, m.role])).toEqual([
			['Bob', 'owner'],
			['Tester', 'member']
		]);
		await rejects(
			as(ada, () => app.teams.rename(team.id, 'Old')),
			403
		);
	});

	it('refuses to transfer to someone outside the team', async () => {
		const { app, ada, bob, team, as } = await setup();
		await rejects(
			as(ada, () => app.teams.transfer(team.id, bob.userId)),
			404
		);
	});

	it('removes a member', async () => {
		const { app, ada, bob, team, as, join } = await setup();
		await join(bob);
		await as(ada, () => app.teams.removeMember(team.id, bob.userId));
		await rejects(
			as(bob, () => app.teams.get(team.id)),
			404
		);
	});

	it('renames and lists teams with the member count', async () => {
		const { app, ada, bob, team, as, join } = await setup();
		await join(bob);
		await as(ada, () => app.teams.rename(team.id, 'Acme Inc'));
		const teams = await as(ada, () => app.teams.list());
		expect(teams.map((t) => [t.name, t.role, t.memberCount])).toEqual([
			["Tester's projects", 'owner', 1],
			['Acme Inc', 'owner', 2]
		]);
	});

	it('refuses to delete a team that still has projects, then deletes it', async () => {
		const { app, ada, team, as } = await setup();
		await as(ada, () =>
			app.projects.create({ key: 'AC', name: 'Acme', teamId: team.id }, 'Tester')
		);
		await rejects(
			as(ada, () => app.teams.delete(team.id)),
			409
		);
		await as(ada, () => app.projects.delete('AC'));
		await as(ada, () => app.teams.delete(team.id));
		await rejects(
			as(ada, () => app.teams.get(team.id)),
			404
		);
	});
});

describe('personal teams', () => {
	it('cannot be deleted, invited to, left, transferred or renamed', async () => {
		const { app, ada, bob, as } = await setup();
		const personal = (await as(ada, () => app.teams.list())).find((t) => t.isPersonal)!;
		await rejects(
			as(ada, () => app.teams.delete(personal.id)),
			409
		);
		await rejects(
			as(ada, () => app.teams.createInvite(personal.id)),
			409
		);
		await rejects(
			as(ada, () => app.teams.leave(personal.id)),
			409
		);
		await rejects(
			as(ada, () => app.teams.transfer(personal.id, bob.userId)),
			409
		);
		await rejects(
			as(ada, () => app.teams.rename(personal.id, 'x')),
			409
		);
	});
});

describe('invites', () => {
	it('stores only a hash and shows the team to a signed-out visitor', async () => {
		const { app, ada, team, as } = await setup();
		const token = await as(ada, () => app.teams.createInvite(team.id, 3));
		expect(await app.teams.inviteTeam(token)).toEqual({ id: team.id, name: 'Acme' });
		const [invite] = (await as(ada, () => app.teams.get(team.id))).invites;
		expect(invite).toMatchObject({ maxUses: 3, uses: 0 });
		expect(invite.id).not.toContain(token);
	});

	it('refuses an unknown, expired or revoked link with the same 410', async () => {
		const { app, ada, bob, team, as } = await setup();
		const expired = await as(ada, () => app.teams.createInvite(team.id));
		const revoked = await as(ada, () => app.teams.createInvite(team.id));
		const [{ id }] = (await as(ada, () => app.teams.get(team.id))).invites.slice(0, 1);
		await as(ada, () => app.teams.revokeInvite(team.id, id));
		time.now += INVITE_TTL_MS + 1;
		try {
			for (const token of ['made-up', expired, revoked]) {
				await rejects(
					as(bob, () => app.teams.join(token)),
					410
				);
				expect(await app.teams.inviteTeam(token)).toBeNull();
			}
		} finally {
			time.now -= INVITE_TTL_MS + 1;
		}
	});

	it('refuses a link whose uses are spent', async () => {
		const { app, ada, bob, team, as } = await setup();
		const carol = await newUser(app, 'Carol');
		const token = await as(ada, () => app.teams.createInvite(team.id, 1));
		await as(bob, () => app.teams.join(token));
		await rejects(
			as(carol, () => app.teams.join(token)),
			410
		);
		expect(await app.teams.inviteTeam(token)).toBeNull();
	});

	it('uses a link once when the same person joins twice', async () => {
		const { app, ada, bob, team, as } = await setup();
		const token = await as(ada, () => app.teams.createInvite(team.id, 5));
		await as(bob, () => app.teams.join(token));
		await as(bob, () => app.teams.join(token));
		expect((await as(ada, () => app.teams.get(team.id))).invites[0].uses).toBe(1);
	});

	it('lets only one of two concurrent joins take the last use', async () => {
		const { app, ada, bob, team, as } = await setup();
		const carol = await newUser(app, 'Carol');
		const token = await as(ada, () => app.teams.createInvite(team.id, 1));
		const results = await Promise.allSettled([
			as(bob, () => app.teams.join(token)),
			as(carol, () => app.teams.join(token))
		]);
		expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect((await as(ada, () => app.teams.get(team.id))).members).toHaveLength(2);
	});
});

describe('moving a project between teams', () => {
	async function withProject() {
		const ctx = await setup();
		const { app, ada, team, as } = ctx;
		const personal = (await as(ada, () => app.teams.list())).find((t) => t.isPersonal)!;
		await as(ada, () => app.projects.create({ key: 'AA', name: 'Alpha' }, 'Tester'));
		return { ...ctx, personal, team };
	}

	it('moves it, with its epics, for the owner of the source team', async () => {
		const { app, ada, team, as } = await withProject();
		await as(ada, () => app.epics.create('AA', { title: 'Plan', tasks: [] }, 'Tester'));
		await as(ada, () => app.teams.moveProject('AA', team.id));
		const project = await as(ada, () => app.projects.get('AA'));
		expect(project.teamId).toBe(team.id);
		expect(await as(ada, () => app.epics.list('AA'))).toHaveLength(1);
	});

	it('refuses a member who does not own the source team', async () => {
		const { app, ada, bob, team, as, join } = await withProject();
		await join(bob);
		await as(ada, () => app.teams.moveProject('AA', team.id));
		const mine = await as(bob, () => app.teams.list());
		await rejects(
			as(bob, () => app.teams.moveProject('AA', mine[0].id)),
			403
		);
	});

	it('refuses a target team the viewer is not in', async () => {
		const { app, ada, bob, as } = await withProject();
		const other = await as(bob, () => app.teams.create('Others'));
		await rejects(
			as(ada, () => app.teams.moveProject('AA', other.id)),
			404
		);
	});

	it('refuses a project linked to a ticketing connection', async () => {
		const { app, ada, team, as } = await withProject();
		await as(ada, () => connectProject(app, 'AA', 'github', { repo: 'a/b' }));
		await rejects(
			as(ada, () => app.teams.moveProject('AA', team.id)),
			409
		);
	});

	it('cuts the former members off at once', async () => {
		const { app, ada, bob, team, as, join } = await withProject();
		await join(bob);
		await as(ada, () => app.teams.moveProject('AA', team.id));
		await as(bob, () => app.projects.get('AA'));
		await as(ada, () => app.teams.removeMember(team.id, bob.userId));
		await rejects(
			as(bob, () => app.projects.get('AA')),
			404
		);
	});

	it('applies to a bearer token on the very next request', async () => {
		const { app, ada, bob, team, as, join } = await withProject();
		await join(bob);
		await as(ada, () => app.teams.moveProject('AA', team.id));
		const tokens = await oauthLogin(app, (await app.users.viewerOf(bob.userId))!);
		expect((await viewerOfToken(app, tokens.access_token))!.teamIds).toContain(team.id);
		await as(ada, () => app.teams.removeMember(team.id, bob.userId));
		expect((await viewerOfToken(app, tokens.access_token))!.teamIds).not.toContain(team.id);
	});
});
