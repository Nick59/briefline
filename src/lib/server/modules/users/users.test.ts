import { describe, expect, it } from 'vitest';
import { all, one, run } from '../../db/connection.ts';
import { hashToken } from '../../auth/sessions.ts';
import { formOf, oauthLogin, TEST_ORIGIN, testApp, viewerOfToken } from '../../testing/app.ts';
import { RESET_TTL_MS, UNVERIFIED_MAX_AGE_MS, VERIFY_TTL_MS } from './service.ts';

const base = { baseUrl: 'http://briefline.test', ip: '1.1.1.1' };
const input = { name: 'Ada', email: 'ada@example.com', password: 'a long password' };
const tokenOf = (link: string | undefined) => link!.split('/').pop()!;

async function setup(seed = false) {
	const time = { now: Date.parse('2026-01-01T00:00:00Z') };
	const ctx = await testApp({}, undefined, { seedDemo: seed }, () => time.now);
	// Start with no accounts, as on a fresh install.
	await run(ctx.app.db, 'DELETE FROM teams');
	await run(ctx.app.db, 'DELETE FROM users');
	const signup = async (extra: Partial<typeof input> = {}) => {
		const data = { ...input, ...extra };
		await ctx.app.users.signup(data, base);
		await ctx.app.users.idle();
		return data;
	};
	const verify = async (email = input.email) => {
		const token = tokenOf(ctx.mailer.linkTo(email));
		expect(await ctx.app.users.verifyEmail(token)).toBe(true);
	};
	return { ...ctx, time, signup, verify };
}

describe('signup', () => {
	it('creates an unverified user with a personal team and mails a verification link', async () => {
		const { app, mailer, signup } = await setup();
		await signup();
		const user = (await one<Record<string, string | null>>(
			app.db,
			`SELECT * FROM users WHERE name = 'Ada'`
		))!;
		expect(user).toMatchObject({ email: 'ada@example.com', email_verified_at: null });
		expect(user.password_hash).toMatch(/^scrypt\$/);
		const teams = await all<{ is_personal: number; role: string }>(
			app.db,
			`SELECT t.is_personal, m.role FROM teams t JOIN team_members m ON m.team_id = t.id
			 WHERE m.user_id = :id`,
			{ id: user.id }
		);
		expect(teams).toEqual([{ is_personal: 1, role: 'owner' }]);
		expect(mailer.sent).toHaveLength(1);
		expect(mailer.linkTo(input.email)).toMatch(/^http:\/\/briefline\.test\/verify-email\/[\w-]+$/);
	});

	it('carries the page the person was heading to in the verification link', async () => {
		const { app, mailer } = await setup();
		await app.users.signup(input, { ...base, next: '/invite/abc' });
		await app.users.idle();
		expect(mailer.linkTo(input.email)).toMatch(/\/verify-email\/[\w-]+\?next=%2Finvite%2Fabc$/);
	});

	it('answers a taken address like a new one, mails its owner, and lets an unverified one be claimed again', async () => {
		const { app, signup, verify, mailer } = await setup();
		await signup();
		await signup({ name: 'Mallory', password: 'another password' });
		expect(await all(app.db, 'SELECT name FROM users')).toEqual([
			expect.objectContaining({ name: 'Mallory' })
		]);
		await verify();
		mailer.sent.length = 0;
		await signup({ email: 'ADA@example.com', name: 'Eve' });
		await app.users.idle();
		expect(await all(app.db, 'SELECT name FROM users')).toEqual([
			expect.objectContaining({ name: 'Mallory' })
		]);
		expect(mailer.sent).toHaveLength(1);
		expect(mailer.sent[0].subject).toMatch(/tried to sign up/);
		expect(mailer.linkTo(input.email)).not.toMatch(/verify-email/);
	});

	it('validates the name, the email and the password', async () => {
		const { signup } = await setup();
		for (const bad of [
			{ name: '' },
			{ name: 'a:b' },
			{ name: 'x'.repeat(61) },
			{ name: 'API' },
			{ email: 'not-an-email' },
			{ password: 'short' }
		])
			await expect(signup(bad)).rejects.toThrow();
	});

	it('creates the user and the team together or not at all', async () => {
		const { app, signup } = await setup();
		app.users.afterFirstUser = async () => {
			throw new Error('seed failed');
		};
		await expect(signup()).rejects.toThrow('seed failed');
		expect(await all(app.db, 'SELECT 1 FROM users')).toEqual([]);
		expect(await all(app.db, 'SELECT 1 FROM teams')).toEqual([]);
		expect(await all(app.db, 'SELECT 1 FROM email_tokens')).toEqual([]);
	});

	it('seeds the demo once, into the personal team of the first account', async () => {
		const { app, signup } = await setup(true);
		await signup();
		await signup({ name: 'Bob', email: 'bob@example.com' });
		const rows = await all<{ key: string; team: string; owner: string }>(
			app.db,
			`SELECT p.key, t.id AS team, u.name AS owner FROM projects p JOIN teams t ON t.id = p.team_id
			 JOIN team_members m ON m.team_id = t.id JOIN users u ON u.id = m.user_id`
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ key: 'SHOP', owner: 'Ada' });
		const connections = await all<{ team_id: string }>(
			app.db,
			'SELECT team_id FROM ticketing_connections'
		);
		expect(connections.map((c) => c.team_id)).toEqual([rows[0].team]);
		const entries = await all<{ actor: string | null; source: string | null }>(
			app.db,
			'SELECT DISTINCT actor, source FROM activity'
		);
		expect(entries.every((e) => e.actor === null)).toBe(true);
		expect(entries.map((e) => e.source)).toContain('seed');
	});

	it('does not seed when the demo is off', async () => {
		const { app, signup } = await setup(false);
		await signup();
		expect(await all(app.db, 'SELECT 1 FROM projects')).toEqual([]);
	});

	it('throttles signups per address', async () => {
		const { signup } = await setup();
		for (let i = 0; i < 10; i++)
			await signup({ name: `U${i}`, email: `u${i}@example.com` }).catch(() => {});
		await expect(signup({ email: 'late@example.com' })).rejects.toMatchObject({ status: 429 });
	});
});

describe('email verification', () => {
	it('verifies once: the link works a single time', async () => {
		const { app, mailer, signup } = await setup();
		await signup();
		const token = tokenOf(mailer.linkTo(input.email));
		expect(await app.users.verifyEmail(token)).toBe(true);
		expect(await app.users.verifyEmail(token)).toBe(false);
		expect(await app.users.verifyEmail('unknown')).toBe(false);
	});

	it('expires after 24 hours', async () => {
		const { app, mailer, signup, time } = await setup();
		await signup();
		const token = tokenOf(mailer.linkTo(input.email));
		time.now += VERIFY_TTL_MS;
		expect(await app.users.verifyEmail(token)).toBe(false);
	});

	it('stores only the hash of a token', async () => {
		const { app, mailer, signup } = await setup();
		await signup();
		const token = tokenOf(mailer.linkTo(input.email));
		const rows = await all<{ token_hash: string; kind: string }>(
			app.db,
			'SELECT token_hash, kind FROM email_tokens'
		);
		expect(rows).toEqual([{ token_hash: hashToken(token), kind: 'verify' }]);
	});

	it('resends a fresh link that replaces the old one, and says nothing about unknown addresses', async () => {
		const { app, mailer, signup, time } = await setup();
		await signup();
		const first = tokenOf(mailer.linkTo(input.email));
		time.now += 1000;
		await app.users.resendVerification(input.email, base);
		await app.users.resendVerification('nobody@example.com', base);
		await app.users.idle();
		expect(mailer.sent.map((m) => m.to)).toEqual([input.email, input.email]);
		expect(await app.users.verifyEmail(first)).toBe(false);
		expect(await app.users.verifyEmail(tokenOf(mailer.linkTo(input.email)))).toBe(true);
		await app.users.resendVerification(input.email, base);
		await app.users.idle();
		expect(mailer.sent).toHaveLength(2);
	});

	it('removes accounts that stay unverified for 7 days, with their personal team', async () => {
		const { app, signup, verify, time } = await setup(true);
		await signup();
		await signup({ name: 'Bob', email: 'bob@example.com' });
		await verify('bob@example.com');
		time.now += UNVERIFIED_MAX_AGE_MS - 1000;
		await app.users.sweep();
		expect(await all(app.db, 'SELECT 1 FROM users')).toHaveLength(2);
		time.now += 2000;
		await app.users.sweep();
		expect(
			(await all<{ name: string }>(app.db, 'SELECT name FROM users')).map((u) => u.name)
		).toEqual(['Bob']);
		expect(await all(app.db, 'SELECT 1 FROM teams')).toHaveLength(1);
		expect(await all(app.db, 'SELECT 1 FROM projects')).toEqual([]);
	});
});

describe('login', () => {
	it('is refused until the email is verified, after the right password', async () => {
		const { app, signup, verify } = await setup();
		const data = await signup();
		await expect(app.users.login(data, base)).rejects.toMatchObject({ code: 'email_not_verified' });
		await verify();
		const login = await app.users.login(data, base);
		expect((await app.users.viewerFor(login.token))?.name).toBe('Ada');
	});

	it('gives the same error for an unknown email and a wrong password', async () => {
		const { app, signup, verify } = await setup();
		const data = await signup();
		await verify();
		const unknown = await app.users
			.login({ email: 'nobody@example.com', password: data.password }, base)
			.catch((e) => e);
		const wrong = await app.users
			.login({ ...data, password: 'wrong wrong wrong' }, base)
			.catch((e) => e);
		expect(unknown.message).toBe(wrong.message);
		expect([unknown.status, unknown.code]).toEqual([wrong.status, wrong.code]);
		expect(unknown.status).toBe(401);
	});

	it('does not hint at an unverified account before the password is right', async () => {
		const { app, signup } = await setup();
		const data = await signup();
		const error = await app.users
			.login({ ...data, password: 'wrong wrong wrong' }, base)
			.catch((e) => e);
		expect(error.code).toBe('invalid_credentials');
	});

	it('throttles after five failures per address and email, and a success resets the count', async () => {
		const { app, signup, verify, time } = await setup();
		const data = await signup();
		await verify();
		const bad = { ...data, password: 'wrong wrong wrong' };
		for (let i = 0; i < 4; i++) await app.users.login(bad, base).catch(() => {});
		await app.users.login(data, base);
		for (let i = 0; i < 5; i++)
			await expect(app.users.login(bad, base)).rejects.toMatchObject({ status: 401 });
		await expect(app.users.login(data, base)).rejects.toMatchObject({ status: 429 });
		await expect(app.users.login(data, { ip: '2.2.2.2' })).resolves.toBeDefined();
		time.now += 15 * 60_000 + 1;
		await expect(app.users.login(data, base)).resolves.toBeDefined();
	});

	it('throttles after thirty failures from one address, whatever the email', async () => {
		const { app, signup, verify } = await setup();
		const data = await signup();
		await verify();
		for (let i = 0; i < 30; i++)
			await app.users
				.login({ email: `nobody${i}@example.com`, password: 'wrong wrong wrong' }, base)
				.catch(() => {});
		await expect(app.users.login(data, base)).rejects.toMatchObject({ status: 429 });
		await expect(app.users.login(data, { ip: '2.2.2.2' })).resolves.toBeDefined();
	});

	it('ends the session on logout', async () => {
		const { app, signup, verify } = await setup();
		const data = await signup();
		await verify();
		const { token } = await app.users.login(data, base);
		await app.users.logout(token);
		expect(await app.users.viewerFor(token)).toBeNull();
	});
});

describe('password reset', () => {
	const reset = async () => {
		const ctx = await setup();
		const data = await ctx.signup();
		await ctx.verify();
		await ctx.app.users.forgotPassword(data.email, base);
		await ctx.app.users.idle();
		return { ...ctx, data, token: tokenOf(ctx.mailer.linkTo(data.email)) };
	};

	it('ends the OAuth grants of the user', async () => {
		const { app, token } = await reset();
		const user = (await one<{ id: string }>(app.db, 'SELECT id FROM users'))!;
		const tokens = await oauthLogin(app, (await app.users.viewerOf(user.id))!);
		await app.users.resetPassword(token, 'a brand new password');
		expect(await viewerOfToken(app, tokens.access_token)).toBeNull();
		await expect(
			app.oauth.token(
				formOf({
					grant_type: 'refresh_token',
					refresh_token: tokens.refresh_token,
					client_id: tokens.clientId
				}),
				TEST_ORIGIN,
				'ip'
			)
		).rejects.toMatchObject({ code: 'invalid_grant' });
	});

	it('sets a new password, ends every session and works once', async () => {
		const { app, data, token } = await reset();
		const old = await app.users.login(data, base);
		await app.users.resetPassword(token, 'a brand new password');
		expect(await app.users.viewerFor(old.token)).toBeNull();
		await expect(app.users.login(data, base)).rejects.toMatchObject({ status: 401 });
		await expect(
			app.users.login({ ...data, password: 'a brand new password' }, base)
		).resolves.toBeDefined();
		await expect(app.users.resetPassword(token, 'yet another password')).rejects.toMatchObject({
			status: 400
		});
	});

	it('expires after an hour', async () => {
		const { app, token, time } = await reset();
		time.now += RESET_TTL_MS;
		await expect(app.users.resetPassword(token, 'a brand new password')).rejects.toMatchObject({
			status: 400
		});
	});

	it('does not burn the link on a password that is too short', async () => {
		const { app, token } = await reset();
		await expect(app.users.resetPassword(token, 'short')).rejects.toMatchObject({ status: 400 });
		await expect(app.users.resetPassword(token, 'a brand new password')).resolves.toBeUndefined();
	});

	it('mails nothing for an unknown or unverified address, and answers the same', async () => {
		const { app, mailer, signup } = await setup();
		await signup();
		await app.users.forgotPassword('nobody@example.com', base);
		await app.users.forgotPassword(input.email, base);
		await app.users.forgotPassword('not an email', base);
		await app.users.idle();
		expect(mailer.sent.map((m) => m.subject)).toEqual(['Confirm your email for Briefline']);
	});

	it('invalidates an older reset link when a new one is asked for', async () => {
		const { app, data, token, mailer } = await reset();
		await app.users.forgotPassword(data.email, base);
		await app.users.idle();
		expect(mailer.sent.filter((m) => m.subject.startsWith('Reset'))).toHaveLength(2);
		await expect(app.users.resetPassword(token, 'a brand new password')).rejects.toBeDefined();
	});
});

describe('users and viewers', () => {
	it('builds a viewer from live team membership', async () => {
		const { app, signup, verify } = await setup();
		const data = await signup();
		await verify();
		const { userId } = await app.users.login(data, base);
		const viewer = await app.users.viewerOf(userId);
		const personal = await one<{ id: string }>(
			app.db,
			'SELECT team_id AS id FROM team_members WHERE user_id = :userId',
			{ userId }
		);
		expect(viewer).toEqual({ userId, name: 'Ada', teamIds: [personal!.id] });
		expect(await app.users.viewerOf('missing')).toBeNull();
	});

	it('keeps a user email unique ignoring case, and allows several users without one', async () => {
		const { app } = await setup();
		await app.users.createUser({ email: null, name: 'A', passwordHash: null });
		await app.users.createUser({ email: null, name: 'B', passwordHash: null });
		await app.users.createUser({ email: 'Same@x.dev', name: 'C', passwordHash: null });
		await expect(
			app.users.createUser({ email: 'same@X.dev', name: 'D', passwordHash: null })
		).rejects.toThrow();
		// The failed second insert left no half-created account behind.
		expect(await all(app.db, `SELECT 1 FROM users WHERE name = 'D'`)).toEqual([]);
		expect(await all(app.db, `SELECT 1 FROM teams WHERE name LIKE 'D%'`)).toEqual([]);
	});
});
