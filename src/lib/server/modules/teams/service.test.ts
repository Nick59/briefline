import { describe, expect, it, vi } from 'vitest';
import { TeamRepository } from './repository.ts';
import { runAs, type Viewer } from '../../core/viewer.ts';
import {
	connectProject,
	joinTeam,
	newUser,
	oauthLogin,
	testApp,
	TEST_ORIGIN,
	viewerOfToken
} from '../../testing/app.ts';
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
	const join = (who: Viewer) => joinTeam(app, ctx.mailer, ada, team.id, who);
	return { ...ctx, ada, bob, team, as, join };
}

const rejects = (promise: Promise<unknown>, status: number) =>
	expect(promise).rejects.toMatchObject({ status });

describe('team ownership rules', () => {
	it('lets only the owner invite, remove, transfer, rename and delete', async () => {
		const { app, ada, bob, team, as, join } = await setup();
		await join(bob);
		await rejects(
			as(bob, () => app.teams.inviteByEmail(team.id, 'carol@test.dev', TEST_ORIGIN)),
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
	const personalOf = async (ctx: Awaited<ReturnType<typeof setup>>) =>
		(await ctx.as(ctx.ada, () => ctx.app.teams.list())).find((t) => t.isPersonal)!;

	it('takes invited members, lets the owner remove them and a member leave', async () => {
		const ctx = await setup();
		const { app, ada, bob, as, mailer } = ctx;
		const personal = await personalOf(ctx);
		await joinTeam(app, mailer, ada, personal.id, bob);
		const detail = await as(ada, () => app.teams.get(personal.id));
		expect(detail.members.map((m) => m.role).sort()).toEqual(['member', 'owner']);
		await rejects(
			as(ada, () => app.teams.leave(personal.id)),
			409
		);
		await as(bob, () => app.teams.leave(personal.id));
		await rejects(
			as(bob, () => app.teams.get(personal.id)),
			404
		);
		await joinTeam(app, mailer, ada, personal.id, bob);
		await as(ada, () => app.teams.removeMember(personal.id, bob.userId));
		await rejects(
			as(bob, () => app.teams.get(personal.id)),
			404
		);
	});

	it('lists, resends and revokes invites for the owner', async () => {
		const ctx = await setup();
		const { app, ada, as } = ctx;
		const personal = await personalOf(ctx);
		await as(ada, () => app.teams.inviteByEmail(personal.id, 'carol@test.dev', TEST_ORIGIN));
		const [invite] = (await as(ada, () => app.teams.get(personal.id))).invites;
		expect(invite?.email).toBe('carol@test.dev');
		await as(ada, () => app.teams.resendInvite(personal.id, invite.id, TEST_ORIGIN));
		// The invite id is the token hash, so resending changes it.
		const [resent] = (await as(ada, () => app.teams.get(personal.id))).invites;
		await as(ada, () => app.teams.revokeInvite(personal.id, resent.id));
		expect((await as(ada, () => app.teams.get(personal.id))).invites).toEqual([]);
	});

	it('cannot be deleted, transferred or renamed', async () => {
		const ctx = await setup();
		const { app, ada, bob, as } = ctx;
		const personal = await personalOf(ctx);
		await rejects(
			as(ada, () => app.teams.delete(personal.id)),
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
	async function invited(email = 'bob@test.dev') {
		const ctx = await setup();
		const { app, ada, team, as, mailer } = ctx;
		const invite = async () => {
			await app.teams.idle();
			return mailer.linkTo(email.trim().toLowerCase())!;
		};
		const send = () => as(ada, () => app.teams.inviteByEmail(team.id, email, TEST_ORIGIN));
		const pending = async () => (await as(ada, () => app.teams.get(team.id))).invites;
		const tokenOf = (link: string) => link.split('/').pop()!;
		return { ...ctx, email, invite, send, pending, tokenOf };
	}

	it('mails the link, stores only its hash and shows the team to a signed-out visitor', async () => {
		const { app, mailer, team, send, invite, pending, tokenOf } = await invited('Bob@Test.dev ');
		await send();
		const link = await invite();
		expect(mailer.sent).toEqual([
			{
				to: 'bob@test.dev',
				subject: "You're invited to join Acme on Briefline",
				text: `Hi,\n\nTester invited you to join the team Acme on Briefline:\n${link}\n\nThe link works once and expires in 7 days. If you did not expect it, ignore this message.\n`
			}
		]);
		expect(link).toMatch(`${TEST_ORIGIN}/invite/`);
		expect(await app.teams.inviteTeam(tokenOf(link), null)).toEqual({
			id: team.id,
			name: 'Acme',
			invitedEmail: null
		});
		const [row] = await pending();
		expect(row).toMatchObject({ email: 'bob@test.dev', maxUses: 1, uses: 0 });
		expect(row.id).not.toContain(tokenOf(link));
	});

	it('refuses a second pending invite for the same address and a current member', async () => {
		const { app, ada, bob, team, as, send, invite, tokenOf } = await invited();
		await send();
		await rejects(send(), 409);
		await rejects(
			as(ada, () => app.teams.inviteByEmail(team.id, 'BOB@test.dev', TEST_ORIGIN)),
			409
		);
		const token = tokenOf(await invite());
		await as(bob, () => app.teams.join(token));
		await rejects(
			as(ada, () => app.teams.inviteByEmail(team.id, 'bob@test.dev', TEST_ORIGIN)),
			409
		);
	});

	it('allows a new invite once the earlier one is cancelled', async () => {
		const { app, ada, team, as, send, pending } = await invited();
		await send();
		const [{ id }] = await pending();
		await as(ada, () => app.teams.revokeInvite(team.id, id));
		expect(await pending()).toHaveLength(0);
		await send();
		expect(await pending()).toHaveLength(1);
	});

	it('rotates the link on resend: the old one stops working, the new one joins', async () => {
		const { app, ada, bob, team, as, mailer, send, invite, pending, tokenOf } = await invited();
		await send();
		const first = await invite();
		time.now += 1000;
		const [{ id }] = await pending();
		await as(ada, () => app.teams.resendInvite(team.id, id, TEST_ORIGIN));
		const second = await invite();
		expect(mailer.sent).toHaveLength(2);
		expect(second).not.toBe(first);
		expect(await pending()).toHaveLength(1);
		await rejects(
			as(bob, () => app.teams.join(tokenOf(first))),
			410
		);
		await as(bob, () => app.teams.join(tokenOf(second)));
		expect((await as(ada, () => app.teams.get(team.id))).members).toHaveLength(2);
	});

	it('cannot resend an invite that is no longer pending', async () => {
		const { app, ada, team, as, send, pending } = await invited();
		await send();
		const [{ id }] = await pending();
		await as(ada, () => app.teams.revokeInvite(team.id, id));
		await rejects(
			as(ada, () => app.teams.resendInvite(team.id, id, TEST_ORIGIN)),
			404
		);
	});

	it('refuses an unknown, expired or cancelled link with the same 410', async () => {
		const { app, ada, bob, team, as, email, send, invite, pending, tokenOf } = await invited();
		await send();
		const cancelled = tokenOf(await invite());
		const [{ id }] = await pending();
		await as(ada, () => app.teams.revokeInvite(team.id, id));
		await as(ada, () => app.teams.inviteByEmail(team.id, email, TEST_ORIGIN));
		const expired = tokenOf(await invite());
		time.now += INVITE_TTL_MS + 1;
		try {
			for (const token of ['made-up', expired, cancelled]) {
				await rejects(
					as(bob, () => app.teams.join(token)),
					410
				);
				expect(await app.teams.inviteTeam(token, null)).toBeNull();
			}
		} finally {
			time.now -= INVITE_TTL_MS + 1;
		}
	});

	it('lets only the invited address join, whatever the letter case', async () => {
		const { app, ada, bob, team, as, send, invite, tokenOf } = await invited('BOB@test.dev');
		const carol = await newUser(app, 'Carol');
		await send();
		const token = tokenOf(await invite());
		await rejects(
			as(carol, () => app.teams.join(token)),
			403
		);
		expect(await app.teams.inviteTeam(token, carol.userId)).toMatchObject({
			invitedEmail: 'bob@test.dev'
		});
		expect(await app.teams.inviteTeam(token, bob.userId)).toMatchObject({ invitedEmail: null });
		await as(bob, () => app.teams.join(token));
		expect((await as(ada, () => app.teams.get(team.id))).members).toHaveLength(2);
	});

	it('uses the invite once when the same person joins twice', async () => {
		const { app, bob, as, send, invite, pending, tokenOf } = await invited();
		await send();
		const token = tokenOf(await invite());
		await as(bob, () => app.teams.join(token));
		await as(bob, () => app.teams.join(token));
		expect(await pending()).toHaveLength(0);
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
