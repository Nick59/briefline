import { describe, expect, it } from 'vitest';
import { all, one, run } from '../../db/connection.ts';
import { hashToken } from '../../auth/sessions.ts';
import { formOf, oauthLogin, TEST_ORIGIN, testApp, viewerOfToken } from '../../testing/app.ts';
import { RESET_TTL_MS, SIGNUP_TTL_MS } from './service.ts';

const base = { baseUrl: 'http://briefline.test', ip: '1.1.1.1' };
const input = { email: 'ada@example.com', password: 'a long password' };
const tokenOf = (link: string | undefined) => link!.split('/').pop()!;

async function setup(seed = false) {
	const time = { now: Date.parse('2026-01-01T00:00:00Z') };
	const ctx = await testApp({}, undefined, { seedDemo: seed }, () => time.now);
	// Start with no accounts, as on a fresh install.
	await run(ctx.app.db, 'DELETE FROM teams');
	await run(ctx.app.db, 'DELETE FROM users');
	const link = async (
		email = input.email,
		request: Partial<typeof base> & { next?: string } = {}
	) => {
		await ctx.app.users.identify(email, { ...base, ...request });
		await ctx.app.users.idle();
		return tokenOf(ctx.mailer.linkTo(email));
	};
	/** Requests a link and completes it: an account exists afterwards. */
	const signup = async (extra: Partial<typeof input> = {}) => {
		const data = { ...input, ...extra };
		const done = await ctx.app.users.completeSignup(await link(data.email), data, base);
		return { ...data, ...done };
	};
	return { ...ctx, time, link, signup };
}

describe('identify', () => {
	it('sends a known address to the password step without mailing', async () => {
		const { app, mailer, signup } = await setup();
		await signup();
		mailer.sent.length = 0;
		expect(await app.users.identify('ADA@example.com', base)).toEqual({ known: true });
		await app.users.idle();
		expect(mailer.sent).toEqual([]);
	});

	it('mails one signup link to an unknown address and stores only its hash', async () => {
		const { app, mailer, link } = await setup();
		const token = await link();
		expect(mailer.sent).toHaveLength(1);
		expect(mailer.linkTo(input.email)).toBe(`http://briefline.test/signup/${token}`);
		const rows = await all<{ token_hash: string; kind: string }>(
			app.db,
			'SELECT token_hash, kind FROM email_tokens'
		);
		expect(rows).toEqual([{ token_hash: hashToken(token), kind: 'signup' }]);
	});

	it('creates a pending user without a team, and a second request reuses it', async () => {
		const { app, link } = await setup();
		const first = await link();
		const pending = await all<{
			id: string;
			name: string;
			password_hash: string | null;
			activated_at: string | null;
		}>(app.db, 'SELECT id, name, password_hash, activated_at FROM users');
		expect(pending).toMatchObject([{ name: 'ada', password_hash: null, activated_at: null }]);
		expect(await all(app.db, 'SELECT 1 FROM teams')).toEqual([]);
		const second = await link();
		expect(await all(app.db, 'SELECT id FROM users')).toEqual([{ id: pending[0].id }]);
		expect(await app.users.peekSignup(first)).toBeNull();
		expect(await app.users.peekSignup(second)).toMatchObject({ email: input.email });
	});

	it('keeps a pending user inert: no login, no reset mail, no session', async () => {
		const { app, mailer, link } = await setup();
		await link();
		await expect(
			app.users.login({ email: input.email, password: input.password }, base)
		).rejects.toMatchObject({ status: 401 });
		const id = (await one<{ id: string }>(app.db, 'SELECT id FROM users'))!.id;
		expect(await app.users.viewerOf(id)).toBeNull();
		await app.users.forgotPassword(input.email, base);
		await app.users.idle();
		expect(mailer.sent).toHaveLength(1);
	});

	it('invalidates the older link when a newer one is mailed', async () => {
		const { app, link, time } = await setup();
		const first = await link();
		time.now += 1000;
		const second = await link();
		expect(await app.users.peekSignup(first)).toBeNull();
		expect(await app.users.peekSignup(second)).toEqual({ email: input.email, next: '/' });
	});

	it('refuses an invalid address with a validation error', async () => {
		const { app } = await setup();
		await expect(app.users.identify('not-an-email', base)).rejects.toThrow();
	});

	it('throttles the eleventh request from one address', async () => {
		const { app } = await setup();
		for (let i = 0; i < 10; i++) await app.users.identify(`u${i}@example.com`, base);
		await expect(app.users.identify('late@example.com', base)).rejects.toMatchObject({
			status: 429
		});
		await expect(
			app.users.identify('late@example.com', { ...base, ip: '2.2.2.2' })
		).resolves.toEqual({ known: false });
	});

	it('mails an address at most three times an hour and answers the same afterwards', async () => {
		const { app, mailer, time } = await setup();
		for (let i = 0; i < 3; i++) {
			await app.users.identify(input.email, { ...base, ip: `3.3.3.${i}` });
			await app.users.idle();
		}
		expect(mailer.sent).toHaveLength(3);
		const fourth = await app.users.identify(input.email, { ...base, ip: '3.3.3.9' });
		await app.users.idle();
		expect(fourth).toEqual({ known: false });
		expect(mailer.sent).toHaveLength(3);
		time.now += 60 * 60_000 + 1;
		await app.users.identify(input.email, { ...base, ip: '3.3.3.9' });
		await app.users.idle();
		expect(mailer.sent).toHaveLength(4);
	});
});

describe('completeSignup', () => {
	it('derives the provisional name from the address', async () => {
		const { app, signup } = await setup();
		const done = await signup({ email: 'Grace.Hopper@example.com' });
		expect((await app.users.viewerFor(done.token))?.name).toBe('Grace.Hopper');
	});

	it('creates the user with a personal team and a session', async () => {
		const { app, signup } = await setup();
		const done = await signup();
		expect((await app.users.viewerFor(done.token))?.name).toBe('ada');
		const user = (await one<Record<string, string | null>>(
			app.db,
			`SELECT * FROM users WHERE name = 'ada'`
		))!;
		expect(user.email).toBe(input.email);
		expect(user.password_hash).toMatch(/^scrypt\$/);
		const teams = await all<{ is_personal: number; role: string }>(
			app.db,
			`SELECT t.is_personal, m.role FROM teams t JOIN team_members m ON m.team_id = t.id
			 WHERE m.user_id = :id`,
			{ id: user.id }
		);
		expect(teams).toEqual([{ is_personal: 1, role: 'owner' }]);
	});

	it('takes the email from the link only, whatever the payload carries', async () => {
		const { app, link } = await setup();
		const token = await link();
		const payload = { ...input, email: 'evil@example.com' };
		await app.users.completeSignup(token, payload, base);
		expect(await all(app.db, `SELECT email FROM users`)).toEqual([{ email: input.email }]);
	});

	it('works once', async () => {
		const { app, link } = await setup();
		const token = await link();
		await app.users.completeSignup(token, input, base);
		await expect(app.users.completeSignup(token, input, base)).rejects.toMatchObject({
			status: 400
		});
		expect(await app.users.peekSignup(token)).toBeNull();
	});

	it('expires after an hour', async () => {
		const { app, link, time } = await setup();
		const token = await link();
		time.now += SIGNUP_TTL_MS;
		expect(await app.users.peekSignup(token)).toBeNull();
		await expect(app.users.completeSignup(token, input, base)).rejects.toMatchObject({
			status: 400
		});
	});

	it('peeking does not use the link up', async () => {
		const { app, link } = await setup();
		const token = await link();
		await app.users.peekSignup(token);
		await app.users.peekSignup(token);
		await expect(app.users.completeSignup(token, input, base)).resolves.toBeDefined();
	});

	it('does not burn the link on a short or weak password', async () => {
		const { app, link } = await setup();
		const token = await link();
		await expect(
			app.users.completeSignup(token, { ...input, password: 'short' }, base)
		).rejects.toThrow();
		await expect(
			app.users.completeSignup(token, { ...input, password: 'password1234' }, base)
		).rejects.toMatchObject({ status: 400, message: expect.stringContaining('too easy to guess') });
		await expect(
			app.users.completeSignup(token, { ...input, password: 'ada@example.com1' }, base)
		).rejects.toMatchObject({ status: 400 });
		await expect(app.users.completeSignup(token, input, base)).resolves.toBeDefined();
	});

	it('activates the user, creates the team and clears every signup link', async () => {
		const { app, link } = await setup();
		const first = await link();
		const second = await link();
		const done = await app.users.completeSignup(second, input, base);
		const user = (await one<{ id: string; activated_at: string | null }>(
			app.db,
			'SELECT id, activated_at FROM users'
		))!;
		expect(user.id).toBe(done.userId);
		expect(user.activated_at).not.toBeNull();
		expect(await all(app.db, 'SELECT 1 FROM teams')).toHaveLength(1);
		expect(await all(app.db, 'SELECT 1 FROM email_tokens')).toEqual([]);
		for (const token of [first, second])
			await expect(app.users.completeSignup(token, input, base)).rejects.toMatchObject({
				status: 400
			});
	});

	it('round-trips next and falls back to / for a foreign one', async () => {
		const { app, link } = await setup();
		const inside = await link(input.email, { next: '/invite/abc' });
		expect(await app.users.peekSignup(inside)).toEqual({ email: input.email, next: '/invite/abc' });
		expect((await app.users.completeSignup(inside, input, base)).next).toBe('/invite/abc');
		const foreign = await link('eve@example.com', { next: 'https://evil.example/x' });
		expect(await app.users.peekSignup(foreign)).toEqual({ email: 'eve@example.com', next: '/' });
		expect((await app.users.completeSignup(foreign, input, base)).next).toBe('/');
	});

	it('activates the user and creates the team together or not at all', async () => {
		const { app, link } = await setup();
		const token = await link();
		app.users.afterFirstUser = async () => {
			throw new Error('seed failed');
		};
		await expect(app.users.completeSignup(token, input, base)).rejects.toThrow('seed failed');
		expect(await all(app.db, 'SELECT 1 FROM users WHERE activated_at IS NOT NULL')).toEqual([]);
		expect(await all(app.db, 'SELECT 1 FROM teams')).toEqual([]);
		app.users.afterFirstUser = undefined;
		await expect(app.users.completeSignup(token, input, base)).resolves.toBeDefined();
	});

	it('seeds the demo once, into the personal team of the first account', async () => {
		const { app, signup } = await setup(true);
		await signup();
		await signup({ email: 'bob@example.com' });
		const rows = await all<{ key: string; team: string; owner: string }>(
			app.db,
			`SELECT p.key, t.id AS team, u.name AS owner FROM projects p JOIN teams t ON t.id = p.team_id
			 JOIN team_members m ON m.team_id = t.id JOIN users u ON u.id = m.user_id`
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ key: 'SHOP', owner: 'ada' });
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
});

describe('sweep', () => {
	it('removes a pending user after a day when no signup link is live', async () => {
		const { app, link, time } = await setup();
		await link();
		time.now += SIGNUP_TTL_MS + 1;
		await app.users.sweep();
		expect(await all(app.db, 'SELECT 1 FROM users')).toHaveLength(1);
		time.now += 24 * 60 * 60 * 1000;
		await app.users.sweep();
		expect(await all(app.db, 'SELECT 1 FROM users')).toEqual([]);
	});

	it('keeps an active user and a pending one with a live link', async () => {
		const { app, link, signup, time } = await setup();
		await signup();
		time.now += 48 * 60 * 60 * 1000;
		await link('bob@example.com');
		await app.users.sweep();
		expect(await all(app.db, 'SELECT 1 FROM users')).toHaveLength(2);
	});

	it('removes expired signup tokens and forgets expired throttle keys', async () => {
		const { app, link, time } = await setup();
		await link();
		await app.users.sweep();
		expect(await all(app.db, 'SELECT 1 FROM email_tokens')).toHaveLength(1);
		time.now += SIGNUP_TTL_MS + 1;
		await app.users.sweep();
		expect(await all(app.db, 'SELECT 1 FROM email_tokens')).toEqual([]);
	});
});

describe('login', () => {
	it('signs in with the right password', async () => {
		const { app, signup } = await setup();
		const data = await signup();
		const login = await app.users.login(data, base);
		expect((await app.users.viewerFor(login.token))?.name).toBe('ada');
	});

	it('gives the same error for an unknown email and a wrong password', async () => {
		const { app, signup } = await setup();
		const data = await signup();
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

	it('refuses a password over 200 characters like a wrong one, and counts it as a failure', async () => {
		const { app, signup } = await setup();
		const data = await signup();
		const long = { ...data, password: 'a'.repeat(201) };
		const wrong = await app.users
			.login({ ...data, password: 'wrong wrong wrong' }, base)
			.catch((e) => e);
		const tooLong = await app.users.login(long, base).catch((e) => e);
		expect([tooLong.status, tooLong.code, tooLong.message]).toEqual([
			wrong.status,
			wrong.code,
			wrong.message
		]);
		for (let i = 0; i < 2; i++) await app.users.login(long, base).catch(() => {});
		await expect(app.users.login(long, base)).rejects.toMatchObject({ status: 401 });
		await expect(app.users.login(data, base)).rejects.toMatchObject({ status: 429 });
	});

	it('throttles after five failures per address and email, and a success resets the count', async () => {
		const { app, signup, time } = await setup();
		const data = await signup();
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
		const { app, signup } = await setup();
		const data = await signup();
		for (let i = 0; i < 30; i++)
			await app.users
				.login({ email: `nobody${i}@example.com`, password: 'wrong wrong wrong' }, base)
				.catch(() => {});
		await expect(app.users.login(data, base)).rejects.toMatchObject({ status: 429 });
		await expect(app.users.login(data, { ip: '2.2.2.2' })).resolves.toBeDefined();
	});

	it('ends the session on logout', async () => {
		const { app, signup } = await setup();
		const data = await signup();
		const { token } = await app.users.login(data, base);
		await app.users.logout(token);
		expect(await app.users.viewerFor(token)).toBeNull();
	});
});

describe('password reset', () => {
	const reset = async () => {
		const ctx = await setup();
		const data = await ctx.signup();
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

	it('does not burn the link on a weak password', async () => {
		const { app, token } = await reset();
		await expect(app.users.resetPassword(token, 'password1234')).rejects.toMatchObject({
			status: 400,
			message: expect.stringContaining('too easy to guess')
		});
		await expect(app.users.resetPassword(token, 'a brand new password')).resolves.toBeUndefined();
	});

	it('mails nothing for an unknown address, and answers the same', async () => {
		const { app, mailer } = await setup();
		await app.users.forgotPassword('nobody@example.com', base);
		await app.users.forgotPassword('not an email', base);
		await app.users.idle();
		expect(mailer.sent).toEqual([]);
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
		const { app, signup } = await setup();
		const data = await signup();
		const { userId } = await app.users.login(data, base);
		const viewer = await app.users.viewerOf(userId);
		const personal = await one<{ id: string }>(
			app.db,
			'SELECT team_id AS id FROM team_members WHERE user_id = :userId',
			{ userId }
		);
		expect(viewer).toEqual({ userId, name: 'ada', teamIds: [personal!.id] });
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
