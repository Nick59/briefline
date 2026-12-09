import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { unauthorized } from '../../http/principal.ts';
import {
	bearer,
	formOf,
	newUser,
	oauthLogin,
	TEST_ORIGIN,
	testApp,
	viewerOfToken
} from '../../testing/app.ts';
import { runAs } from '../../core/viewer.ts';
import { authorizationServerMetadata, protectedResourceMetadata } from './metadata.ts';
import { OAuthRepository } from './repository.ts';
import { ACCESS_TTL_MS, CODE_TTL_MS, OAuthError, OAuthService, REFRESH_TTL_MS } from './service.ts';

const time = { now: Date.parse('2026-03-01T10:00:00Z') };
const setup = () => testApp({}, undefined, {}, () => time.now);

const rejects = (promise: Promise<unknown>, code: string) =>
	expect(promise).rejects.toMatchObject({ code });

const refreshWith = (
	app: Awaited<ReturnType<typeof setup>>['app'],
	token: string,
	clientId: string
) =>
	app.oauth.token(
		formOf({ grant_type: 'refresh_token', refresh_token: token, client_id: clientId }),
		TEST_ORIGIN,
		'ip'
	);

const count = async (app: Awaited<ReturnType<typeof setup>>['app'], table: string) =>
	Number((await app.db.executor.query(`SELECT COUNT(*) AS n FROM ${table}`, [])).rows[0].n);

describe('registration', () => {
	it('registers a public client', async () => {
		const { app } = await setup();
		const client = await app.oauth.register({
			client_name: 'Claude Code',
			redirect_uris: ['https://x.test/cb', 'http://127.0.0.1/cb']
		});
		expect(client).toMatchObject({
			client_name: 'Claude Code',
			token_endpoint_auth_method: 'none',
			redirect_uris: ['https://x.test/cb', 'http://127.0.0.1/cb']
		});
		expect(client.client_id).toEqual(expect.any(String));
	});

	it.each([
		['a custom scheme', { redirect_uris: ['myapp://cb'] }, 'invalid_redirect_uri'],
		['a fragment', { redirect_uris: ['https://x.test/cb#a'] }, 'invalid_redirect_uri'],
		['no redirect URI', { redirect_uris: [] }, 'invalid_redirect_uri'],
		[
			'eleven redirect URIs',
			{ redirect_uris: Array(11).fill('https://x.test/cb') },
			'invalid_redirect_uri'
		],
		[
			'a client secret method',
			{ redirect_uris: ['https://x.test/cb'], token_endpoint_auth_method: 'client_secret_basic' },
			'invalid_client_metadata'
		],
		[
			'a name over 100 characters',
			{ redirect_uris: ['https://x.test/cb'], client_name: 'n'.repeat(101) },
			'invalid_client_metadata'
		],
		['a body that is not an object', null, 'invalid_client_metadata']
	])('refuses %s', async (_label, body, code) => {
		const { app } = await setup();
		await rejects(app.oauth.register(body), code);
	});

	it('stores nothing, however often it is called', async () => {
		const { app } = await setup();
		for (let i = 0; i < 30; i++) await app.oauth.register({ redirect_uris: ['https://x.test/cb'] });
		expect(await count(app, 'oauth_clients')).toBe(0);
	});

	it('refuses to register without a secret key to seal the client_id', async () => {
		const { app } = await testApp({ BRIEFLINE_SECRET_KEY: '' });
		await rejects(
			app.oauth.register({ redirect_uris: ['https://x.test/cb'] }),
			'temporarily_unavailable'
		);
	});
});

describe('sealed client_id', () => {
	const params = (clientId: string) =>
		new Map([
			['client_id', clientId],
			['redirect_uri', 'https://x.test/cb'],
			['response_type', 'code'],
			['code_challenge', createHash('sha256').update('v'.repeat(43)).digest('base64url')],
			['code_challenge_method', 'S256']
		]);

	it('is accepted for 24 hours, then refused', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app } = await setup();
		const { client_id } = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] });
		const check = (id: string) => app.oauth.checkAuthorize((n) => params(id).get(n), TEST_ORIGIN);
		time.now += 24 * 60 * 60_000 - 1000;
		expect((await check(client_id as string)).kind).toBe('ok');
		time.now += 2000;
		expect((await check(client_id as string)).kind).toBe('error');
	});

	it('is refused once tampered with, forged, or taken from another sealed value', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app } = await setup();
		const { client_id } = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] });
		const id = client_id as string;
		const flipped = id.slice(0, -3) + (id.endsWith('AAA') ? 'BBB' : 'AAA');
		const foreign = 'bcl1.' + app.secrets.encrypt(JSON.stringify({ email: 'a@b.test', at: 1 }));
		const wrongPurpose =
			'bcl1.' +
			app.secrets.encrypt(
				JSON.stringify({
					p: 'other',
					iat: time.now,
					name: 'x',
					redirectUris: ['https://x.test/cb']
				})
			);
		for (const bad of [flipped, foreign, wrongPurpose, id.slice(5), 'bcl1.nope']) {
			const check = await app.oauth.checkAuthorize((n) => params(bad).get(n), TEST_ORIGIN);
			expect(check.kind).toBe('error');
		}
	});

	it('is stored by the first approval, and later calls find the client', async () => {
		const { app, user } = await setup();
		expect(await count(app, 'oauth_clients')).toBe(0);
		const first = await oauthLogin(app, user);
		expect(await count(app, 'oauth_clients')).toBe(1);
		const refreshed = await refreshWith(app, first.refresh_token, first.clientId);
		expect(await viewerOfToken(app, refreshed.access_token)).toEqual(user);
		const again = await app.oauth.checkAuthorize(
			(n) => new Map([...params(first.clientId), ['redirect_uri', first.redirectUri]]).get(n),
			TEST_ORIGIN
		);
		expect(again.kind).toBe('ok');
	});

	it('is refused at the token endpoint until a user has approved it', async () => {
		const { app } = await setup();
		const { client_id } = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] });
		await rejects(
			app.oauth.token(
				formOf({ grant_type: 'refresh_token', refresh_token: 'x', client_id: client_id as string }),
				TEST_ORIGIN,
				'ip'
			),
			'invalid_client'
		);
	});
});

describe('client id metadata document', () => {
	const URL_ID = 'https://claude.example/oauth/client.json';
	const document = (overrides: Record<string, unknown> = {}) => ({
		client_id: URL_ID,
		client_name: 'Claude Example',
		redirect_uris: ['https://claude.example/cb'],
		...overrides
	});
	const respondWith = (
		body: unknown,
		init: ResponseInit = { headers: { 'content-type': 'application/json' } }
	) => {
		const calls: string[] = [];
		const fetcher = (async (url: string) => {
			calls.push(url);
			return new Response(JSON.stringify(body), init);
		}) as unknown as typeof fetch;
		return { calls, fetcher };
	};
	const serviceWith = async (fetcher: typeof fetch) => {
		const { app, user } = await setup();
		const service = new OAuthService(
			app.db,
			new OAuthRepository(app.db),
			(id) => app.users.viewerOf(id),
			app.secrets,
			fetcher,
			() => time.now
		);
		return { service, user };
	};
	const authorize = (service: OAuthService, redirectUri = 'https://claude.example/cb') => {
		const values = new Map([
			['client_id', URL_ID],
			['redirect_uri', redirectUri],
			['response_type', 'code'],
			['code_challenge', createHash('sha256').update('v'.repeat(43)).digest('base64url')],
			['code_challenge_method', 'S256']
		]);
		return service.checkAuthorize((n) => values.get(n), TEST_ORIGIN);
	};

	it('shows the document host, and stores the client under the URL on approval', async () => {
		const { service, user } = await serviceWith(respondWith(document()).fetcher);
		const check = await authorize(service);
		expect(check).toMatchObject({
			kind: 'ok',
			verifiedHost: 'claude.example',
			client: { id: URL_ID, name: 'Claude Example' }
		});
		if (check.kind !== 'ok') throw new Error('expected ok');
		const code = new URL(await runAs(user, () => service.approve(check))).searchParams.get('code')!;
		const tokens = await service.token(
			formOf({
				grant_type: 'authorization_code',
				client_id: URL_ID,
				code,
				redirect_uri: 'https://claude.example/cb',
				code_verifier: 'v'.repeat(43)
			}),
			TEST_ORIGIN,
			'ip'
		);
		const refreshed = await service.token(
			formOf({
				grant_type: 'refresh_token',
				refresh_token: tokens.refresh_token,
				client_id: URL_ID
			}),
			TEST_ORIGIN,
			'ip'
		);
		expect(refreshed.access_token).toBeTruthy();
	});

	it('does not redirect errors for a document client nobody approved yet', async () => {
		const { service } = await serviceWith(respondWith(document()).fetcher);
		const values = new Map([
			['client_id', URL_ID],
			['redirect_uri', 'https://claude.example/cb'],
			['response_type', 'token']
		]);
		expect((await service.checkAuthorize((n) => values.get(n), TEST_ORIGIN)).kind).toBe('error');
	});

	it('caches the document, and fetches it again once the entry expired', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const served = respondWith(document());
		const { service } = await serviceWith(served.fetcher);
		await authorize(service);
		await authorize(service);
		expect(served.calls).toHaveLength(1);
		time.now += 5 * 60_000 + 1;
		await authorize(service);
		expect(served.calls).toHaveLength(2);
	});

	it('respects a shorter max-age and never caches no-store', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const short = respondWith(document(), {
			headers: { 'content-type': 'application/json', 'cache-control': 'max-age=10' }
		});
		const { service } = await serviceWith(short.fetcher);
		await authorize(service);
		time.now += 11_000;
		await authorize(service);
		expect(short.calls).toHaveLength(2);
		const none = respondWith(document(), {
			headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
		});
		const other = await serviceWith(none.fetcher);
		await authorize(other.service);
		await authorize(other.service);
		expect(none.calls).toHaveLength(2);
	});

	it.each([
		['a client_id that is another URL', document({ client_id: 'https://evil.example/x' })],
		['no redirect_uris', document({ redirect_uris: undefined })],
		['an http redirect URI', document({ redirect_uris: ['http://claude.example/cb'] })],
		[
			'a redirect_uris value that is not an array',
			document({ redirect_uris: 'https://claude.example/cb' })
		]
	])('refuses a document with %s', async (_label, body) => {
		const { service } = await serviceWith(respondWith(body).fetcher);
		expect((await authorize(service)).kind).toBe('error');
	});

	it('refuses a document that is not JSON, an error status, or a failing fetch', async () => {
		const html = respondWith(document(), { headers: { 'content-type': 'text/html' } });
		expect((await authorize((await serviceWith(html.fetcher)).service)).kind).toBe('error');
		const missing = respondWith(
			{},
			{ status: 404, headers: { 'content-type': 'application/json' } }
		);
		expect((await authorize((await serviceWith(missing.fetcher)).service)).kind).toBe('error');
		const failing = (async () => {
			throw new Error('too large');
		}) as unknown as typeof fetch;
		expect((await authorize((await serviceWith(failing)).service)).kind).toBe('error');
	});

	it('refuses a redirect URI the document does not list', async () => {
		const { service } = await serviceWith(respondWith(document()).fetcher);
		expect((await authorize(service, 'https://evil.example/cb')).kind).toBe('error');
	});

	it('is not fetched for a client_id that is not an https URL with a path', async () => {
		const served = respondWith(document());
		const { service } = await serviceWith(served.fetcher);
		for (const id of ['http://claude.example/c.json', 'https://claude.example/', 'nope']) {
			const values = new Map([['client_id', id]]);
			expect((await service.checkAuthorize((n) => values.get(n), TEST_ORIGIN)).kind).toBe('error');
		}
		expect(served.calls).toHaveLength(0);
	});
});

describe('authorize request', () => {
	// A client is only stored, and so only trusted with redirects, after a user approved it.
	const request = async (overrides: Record<string, string | undefined> = {}, approved = false) => {
		const { app, user } = await setup();
		const client = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] });
		const base: Record<string, string | undefined> = {
			client_id: client.client_id as string,
			redirect_uri: 'https://x.test/cb',
			response_type: 'code',
			state: 's1',
			code_challenge: createHash('sha256').update('v'.repeat(43)).digest('base64url'),
			code_challenge_method: 'S256'
		};
		if (approved) {
			const valid = await app.oauth.checkAuthorize((n) => base[n], TEST_ORIGIN);
			if (valid.kind !== 'ok') throw new Error('expected ok');
			await runAs(user, () => app.oauth.approve(valid));
		}
		const params = { ...base, ...overrides };
		return { app, user, check: await app.oauth.checkAuthorize((n) => params[n], TEST_ORIGIN) };
	};

	it('accepts a complete request and defaults the resource to the MCP endpoint', async () => {
		const { check } = await request();
		expect(check).toMatchObject({
			kind: 'ok',
			request: { resource: `${TEST_ORIGIN}/mcp`, state: 's1' }
		});
	});

	it('shows an error page, never a redirect, for an unknown client or an unregistered redirect URI', async () => {
		expect((await request({ client_id: 'nope' })).check.kind).toBe('error');
		expect((await request({ redirect_uri: 'https://evil.test/cb' })).check.kind).toBe('error');
		expect((await request({ redirect_uri: undefined })).check.kind).toBe('error');
	});

	it.each([
		['no challenge', { code_challenge: undefined }, 'invalid_request'],
		['the plain method', { code_challenge_method: 'plain' }, 'invalid_request'],
		['no method', { code_challenge_method: undefined }, 'invalid_request'],
		['a malformed challenge', { code_challenge: 'short' }, 'invalid_request'],
		['response_type token', { response_type: 'token' }, 'unsupported_response_type'],
		['another resource', { resource: 'https://other.test/mcp' }, 'invalid_target']
	])('redirects the error back to an approved client for %s', async (_label, overrides, error) => {
		const { check } = await request(overrides, true);
		expect(check.kind).toBe('redirect');
		const url = new URL((check as { url: string }).url);
		expect(url.origin + url.pathname).toBe('https://x.test/cb');
		expect(url.searchParams.get('error')).toBe(error);
		expect(url.searchParams.get('state')).toBe('s1');
	});

	it('shows an error page instead of redirecting for a client nobody approved yet', async () => {
		const { check } = await request({ response_type: 'token' });
		expect(check.kind).toBe('error');
	});

	it('answers access_denied with the state', async () => {
		const { app, check } = await request();
		if (check.kind !== 'ok') throw new Error('expected ok');
		const url = new URL(app.oauth.deny(check.request));
		expect(url.searchParams.get('error')).toBe('access_denied');
		expect(url.searchParams.get('state')).toBe('s1');
	});
});

describe('authorization code', () => {
	it('is exchanged once for an access and a refresh token', async () => {
		const { app, user } = await setup();
		const tokens = await oauthLogin(app, user);
		expect(tokens).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'mcp' });
		expect(await viewerOfToken(app, tokens.access_token)).toEqual(user);
	});

	it('cannot be used twice, and the second try gets nothing', async () => {
		const { app, user } = await setup();
		const first = await oauthLogin(app, user);
		await rejects(
			app.oauth.token(
				formOf({
					grant_type: 'authorization_code',
					client_id: first.clientId,
					code: first.code,
					redirect_uri: first.redirectUri,
					code_verifier: first.verifier
				}),
				TEST_ORIGIN,
				'ip'
			),
			'invalid_grant'
		);
	});

	it('revokes the tokens it produced when it is replayed', async () => {
		const { app, user } = await setup();
		const first = await oauthLogin(app, user);
		const replay = app.oauth.token(
			formOf({
				grant_type: 'authorization_code',
				client_id: first.clientId,
				code: first.code,
				redirect_uri: first.redirectUri,
				code_verifier: first.verifier
			}),
			TEST_ORIGIN,
			'ip'
		);
		await rejects(replay, 'invalid_grant');
		expect(await viewerOfToken(app, first.access_token)).toBeNull();
		await rejects(refreshWith(app, first.refresh_token, first.clientId), 'invalid_grant');
	});

	// A fresh code for each case: it is spent by any failed attempt.
	const attempt = async (change: (values: Record<string, string>) => void, wait = 0) => {
		const { app, user } = await setup();
		const registered = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] });
		const verifier = randomBytes(32).toString('base64url');
		const params = new Map([
			['client_id', registered.client_id as string],
			['redirect_uri', 'https://x.test/cb'],
			['response_type', 'code'],
			['code_challenge', createHash('sha256').update(verifier).digest('base64url')],
			['code_challenge_method', 'S256']
		]);
		const check = await app.oauth.checkAuthorize((n) => params.get(n), TEST_ORIGIN);
		if (check.kind !== 'ok') throw new Error('expected ok');
		const code = new URL(await runAs(user, () => app.oauth.approve(check))).searchParams.get(
			'code'
		)!;
		time.now += wait;
		const values: Record<string, string> = {
			grant_type: 'authorization_code',
			client_id: registered.client_id as string,
			code,
			redirect_uri: 'https://x.test/cb',
			code_verifier: verifier
		};
		change(values);
		return app.oauth.token(formOf(values), TEST_ORIGIN, 'ip');
	};

	it('works inside its 60 seconds, and not after', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		expect((await attempt(() => {}, CODE_TTL_MS - 1000)).access_token).toBeTruthy();
		time.now = Date.parse('2026-03-01T10:00:00Z');
		await rejects(
			attempt(() => {}, CODE_TTL_MS + 1000),
			'invalid_grant'
		);
	});

	it.each([
		[
			'the wrong verifier',
			(v: Record<string, string>) => (v.code_verifier = 'w'.repeat(43)),
			'invalid_grant'
		],
		['no verifier', (v: Record<string, string>) => delete v.code_verifier, 'invalid_request'],
		[
			'another redirect URI',
			(v: Record<string, string>) => (v.redirect_uri = 'https://x.test/other'),
			'invalid_grant'
		],
		['another client', (v: Record<string, string>) => (v.client_id = 'unknown'), 'invalid_client'],
		[
			'another resource',
			(v: Record<string, string>) => (v.resource = 'https://other.test/mcp'),
			'invalid_target'
		],
		[
			'an unknown grant type',
			(v: Record<string, string>) => (v.grant_type = 'password'),
			'unsupported_grant_type'
		]
	])('is refused with %s', async (_label, change, code) => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		await rejects(attempt(change), code);
	});

	it('is refused for a client other than the one it was issued to', async () => {
		const { app, user } = await setup();
		const first = await oauthLogin(app, user);
		const other = await oauthLogin(app, user, { redirectUri: 'https://other.test/cb' });
		const { code } = await oauthLogin(app, user, { redirectUri: first.redirectUri });
		await rejects(
			app.oauth.token(
				formOf({
					grant_type: 'authorization_code',
					client_id: other.clientId,
					code,
					redirect_uri: first.redirectUri,
					code_verifier: first.verifier
				}),
				TEST_ORIGIN,
				'ip'
			),
			'invalid_grant'
		);
	});

	it('throttles the token endpoint per address', async () => {
		const { app } = await setup();
		const call = () => app.oauth.token(formOf({}), TEST_ORIGIN, 'busy');
		for (let i = 0; i < 120; i++) await rejects(call(), 'invalid_client');
		await expect(call()).rejects.toMatchObject({ status: 429 });
	});
});

describe('refresh tokens', () => {
	it('rotate: the new pair works and the old refresh token no longer does', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		const first = await oauthLogin(app, user);
		const second = await refreshWith(app, first.refresh_token, first.clientId);
		expect(second.refresh_token).not.toBe(first.refresh_token);
		expect(await viewerOfToken(app, second.access_token)).toEqual(user);
		await rejects(refreshWith(app, first.refresh_token, first.clientId), 'invalid_grant');
	});

	it('kill the whole grant when a rotated one is presented again', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		const first = await oauthLogin(app, user);
		const second = await refreshWith(app, first.refresh_token, first.clientId);
		await rejects(refreshWith(app, first.refresh_token, first.clientId), 'invalid_grant');
		await rejects(refreshWith(app, second.refresh_token, first.clientId), 'invalid_grant');
		expect(await viewerOfToken(app, second.access_token)).toBeNull();
		expect(await viewerOfToken(app, first.access_token)).toBeNull();
	});

	it('are refused for another client, or after 30 days', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		const first = await oauthLogin(app, user);
		const other = await oauthLogin(app, user, { redirectUri: 'https://other.test/cb' });
		await rejects(refreshWith(app, first.refresh_token, other.clientId), 'invalid_grant');
		time.now += REFRESH_TTL_MS + 1000;
		await rejects(refreshWith(app, first.refresh_token, first.clientId), 'invalid_grant');
	});
});

describe('access tokens on the machine endpoints', () => {
	it('expire after an hour', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		const tokens = await oauthLogin(app, user);
		time.now += ACCESS_TTL_MS - 1000;
		expect(await viewerOfToken(app, tokens.access_token)).toEqual(user);
		time.now += 2000;
		expect(await viewerOfToken(app, tokens.access_token)).toBeNull();
	});

	it('are refused for another resource, a refresh token, a made-up token and no token', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		const tokens = await oauthLogin(app, user);
		expect(
			await app.oauth.resolveBearer(bearer(tokens.access_token), 'https://other.test')
		).toBeNull();
		expect(await viewerOfToken(app, tokens.refresh_token)).toBeNull();
		expect(await viewerOfToken(app, 'made-up')).toBeNull();
		expect(await app.oauth.resolveBearer(new Headers(), TEST_ORIGIN)).toBeNull();
	});

	it("act as the token's own user, and as nobody else", async () => {
		const { app, user: ada } = await setup();
		const bob = await newUser(app, 'Bob');
		const adaToken = await oauthLogin(app, ada);
		const bobToken = await oauthLogin(app, bob);
		expect(await viewerOfToken(app, adaToken.access_token)).toEqual(ada);
		expect(await viewerOfToken(app, bobToken.access_token)).toEqual(bob);
	});

	it('follow live team membership', async () => {
		const { app, user: ada } = await setup();
		const bob = await newUser(app, 'Bob');
		const token = await oauthLogin(app, bob);
		await app.db.executor.query(
			'INSERT INTO team_members (team_id, user_id, role, created_at) VALUES ($1, $2, $3, $4)',
			[ada.teamIds[0], bob.userId, 'member', new Date().toISOString()]
		);
		expect((await viewerOfToken(app, token.access_token))?.teamIds.sort()).toEqual(
			[ada.teamIds[0], ...bob.teamIds].sort()
		);
	});
});

describe('revocation', () => {
	it('answers 401 afterwards for the access token and the refresh token alike', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		for (const which of ['access_token', 'refresh_token'] as const) {
			const tokens = await oauthLogin(app, user);
			expect(await viewerOfToken(app, tokens.access_token)).toEqual(user);
			await app.oauth.revoke(tokens[which]);
			expect(await viewerOfToken(app, tokens.access_token)).toBeNull();
			await rejects(refreshWith(app, tokens.refresh_token, tokens.clientId), 'invalid_grant');
		}
	});

	it('says nothing about an unknown token', async () => {
		const { app } = await setup();
		expect(await app.oauth.revoke('unknown')).toBeUndefined();
		expect(await app.oauth.revoke(undefined)).toBeUndefined();
	});

	it('lists the connected apps of the viewer only, and revokes only their own', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user: ada } = await setup();
		const bob = await newUser(app, 'Bob');
		const adaToken = await oauthLogin(app, ada);
		await oauthLogin(app, bob);
		const [grant] = await runAs(ada, () => app.oauth.grants());
		expect(grant).toMatchObject({ clientName: 'Test agent' });
		expect(await runAs(ada, () => app.oauth.grants())).toHaveLength(1);
		await runAs(bob, () => app.oauth.revokeGrant(grant.grantId));
		expect(await viewerOfToken(app, adaToken.access_token)).toEqual(ada);
		await runAs(ada, () => app.oauth.revokeGrant(grant.grantId));
		expect(await viewerOfToken(app, adaToken.access_token)).toBeNull();
		expect(await runAs(ada, () => app.oauth.grants())).toEqual([]);
	});
});

describe('sweep', () => {
	it('drops expired tokens and codes, and keeps the approved client', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		await oauthLogin(app, user);
		const count = async (table: string) =>
			Number((await app.db.executor.query(`SELECT COUNT(*) AS n FROM ${table}`, [])).rows[0].n);
		expect([await count('oauth_clients'), await count('oauth_tokens')]).toEqual([1, 2]);
		time.now += 25 * 60 * 60_000;
		await app.oauth.sweep();
		expect([await count('oauth_clients'), await count('oauth_tokens')]).toEqual([1, 1]);
		time.now += REFRESH_TTL_MS;
		await app.oauth.sweep();
		expect([await count('oauth_clients'), await count('oauth_tokens')]).toEqual([1, 0]);
	});
});

describe('discovery', () => {
	it('advertises S256, the registration and revocation endpoints and the MCP resource', () => {
		expect(authorizationServerMetadata(TEST_ORIGIN)).toMatchObject({
			issuer: TEST_ORIGIN,
			code_challenge_methods_supported: ['S256'],
			registration_endpoint: `${TEST_ORIGIN}/oauth/register`,
			revocation_endpoint: `${TEST_ORIGIN}/oauth/revoke`,
			token_endpoint_auth_methods_supported: ['none'],
			client_id_metadata_document_supported: true
		});
		expect(protectedResourceMetadata(TEST_ORIGIN)).toMatchObject({
			resource: `${TEST_ORIGIN}/mcp`,
			authorization_servers: [TEST_ORIGIN]
		});
	});

	it('challenges a request without a token, and names invalid_token when one was sent', () => {
		const header = (sent: boolean) =>
			unauthorized(TEST_ORIGIN, sent).headers.get('www-authenticate');
		expect(header(false)).toBe(
			`Bearer resource_metadata="${TEST_ORIGIN}/.well-known/oauth-protected-resource", scope="mcp"`
		);
		expect(header(true)).toBe(
			`Bearer resource_metadata="${TEST_ORIGIN}/.well-known/oauth-protected-resource", scope="mcp", error="invalid_token"`
		);
		expect(unauthorized(TEST_ORIGIN, false).status).toBe(401);
	});
});

describe('errors', () => {
	it('carry the RFC 6749 code and an HTTP status', () => {
		const error = new OAuthError('invalid_grant', 'x');
		expect([error.code, error.status]).toEqual(['invalid_grant', 400]);
	});
});
