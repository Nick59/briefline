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
import { ACCESS_TTL_MS, CODE_TTL_MS, OAuthError, REFRESH_TTL_MS } from './service.ts';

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

describe('registration', () => {
	it('registers a public client', async () => {
		const { app } = await setup();
		const client = await app.oauth.register(
			{ client_name: 'Claude Code', redirect_uris: ['https://x.test/cb', 'http://127.0.0.1/cb'] },
			'ip'
		);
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
		await rejects(app.oauth.register(body, 'ip'), code);
	});

	it('throttles registrations per address', async () => {
		const { app } = await setup();
		const register = (ip: string) =>
			app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, ip);
		for (let i = 0; i < 20; i++) await register('busy');
		await expect(register('busy')).rejects.toMatchObject({
			code: 'temporarily_unavailable',
			status: 429
		});
		await register('quiet');
	});

	it('throttles registrations across all addresses', async () => {
		const { app } = await setup();
		const register = (ip: string) =>
			app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, ip);
		for (let i = 0; i < 200; i++) await register(`ip-${i}`);
		await expect(register('fresh')).rejects.toMatchObject({
			code: 'temporarily_unavailable',
			status: 429
		});
	});
});

describe('authorize request', () => {
	const request = async (overrides: Record<string, string | undefined> = {}) => {
		const { app, user } = await setup();
		const client = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, 'ip');
		const params: Record<string, string | undefined> = {
			client_id: client.client_id as string,
			redirect_uri: 'https://x.test/cb',
			response_type: 'code',
			state: 's1',
			code_challenge: createHash('sha256').update('v'.repeat(43)).digest('base64url'),
			code_challenge_method: 'S256',
			...overrides
		};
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
	])('redirects the error back to the client for %s', async (_label, overrides, error) => {
		const { check } = await request(overrides);
		expect(check.kind).toBe('redirect');
		const url = new URL((check as { url: string }).url);
		expect(url.origin + url.pathname).toBe('https://x.test/cb');
		expect(url.searchParams.get('error')).toBe(error);
		expect(url.searchParams.get('state')).toBe('s1');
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
		const registered = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, 'ip');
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
		const code = new URL(
			await runAs(user, () => app.oauth.approve(check.request))
		).searchParams.get('code')!;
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
		const other = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, 'ip');
		const { code } = await oauthLogin(app, user, { redirectUri: first.redirectUri });
		await rejects(
			app.oauth.token(
				formOf({
					grant_type: 'authorization_code',
					client_id: other.client_id as string,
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
		const other = await app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, 'ip');
		await rejects(
			refreshWith(app, first.refresh_token, other.client_id as string),
			'invalid_grant'
		);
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
	it('drops expired tokens and codes, and clients that never got a token', async () => {
		time.now = Date.parse('2026-03-01T10:00:00Z');
		const { app, user } = await setup();
		await oauthLogin(app, user);
		await app.oauth.register({ redirect_uris: ['https://x.test/cb'] }, 'ip');
		const count = async (table: string) =>
			Number((await app.db.executor.query(`SELECT COUNT(*) AS n FROM ${table}`, [])).rows[0].n);
		expect([await count('oauth_clients'), await count('oauth_tokens')]).toEqual([2, 2]);
		time.now += 25 * 60 * 60_000;
		await app.oauth.sweep();
		expect([await count('oauth_clients'), await count('oauth_tokens')]).toEqual([1, 1]);
		time.now += REFRESH_TTL_MS;
		await app.oauth.sweep();
		expect([await count('oauth_clients'), await count('oauth_tokens')]).toEqual([0, 0]);
	});
});

describe('discovery', () => {
	it('advertises S256, the registration and revocation endpoints and the MCP resource', () => {
		expect(authorizationServerMetadata(TEST_ORIGIN)).toMatchObject({
			issuer: TEST_ORIGIN,
			code_challenge_methods_supported: ['S256'],
			registration_endpoint: `${TEST_ORIGIN}/oauth/register`,
			revocation_endpoint: `${TEST_ORIGIN}/oauth/revoke`,
			token_endpoint_auth_methods_supported: ['none']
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
