import { createHash, createSign, generateKeyPairSync } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { all, one, run } from '../../db/connection.ts';
import { testApp } from '../../testing/app.ts';
import { OidcUnavailableError, OpenIdClient, type OidcClaims } from './oidc.ts';

const REDIRECT = 'https://briefline.test/login/oidc/callback';
const b64 = (value: object | Buffer) =>
	Buffer.from(value instanceof Buffer ? value : JSON.stringify(value)).toString('base64url');

/** A minimal OpenID provider: discovery, JWKS and a token endpoint that signs RS256 ID tokens. */
class FakeIssuer {
	readonly #keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
	readonly #server: Server = createServer((req, res) => void this.#handle(req, res));
	issuer = '';
	challenge = '';
	/** Claims added to the next ID token; `nonce` defaults to the one the client sent. */
	claims: Record<string, unknown> = {};
	tokenRequests = 0;

	async start() {
		await new Promise<void>((done) => this.#server.listen(0, '127.0.0.1', done));
		this.issuer = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
	}

	stop() {
		this.#server.close();
	}

	#idToken(nonce: string | undefined) {
		const header = b64({ alg: 'RS256', kid: 'k1' });
		const now = Math.floor(Date.now() / 1000);
		const body = b64({
			iss: this.issuer,
			aud: 'client-id',
			iat: now,
			exp: now + 300,
			sub: 'subject-1',
			nonce,
			...this.claims
		});
		const signature = createSign('RSA-SHA256')
			.update(`${header}.${body}`)
			.sign(this.#keys.privateKey);
		return `${header}.${body}.${b64(signature)}`;
	}

	async #handle(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) {
		const json = (value: unknown) => {
			res.setHeader('content-type', 'application/json');
			res.end(JSON.stringify(value));
		};
		if (req.url === '/.well-known/openid-configuration') {
			return json({
				issuer: this.issuer,
				authorization_endpoint: `${this.issuer}/authorize`,
				token_endpoint: `${this.issuer}/token`,
				jwks_uri: `${this.issuer}/jwks`,
				response_types_supported: ['code'],
				subject_types_supported: ['public'],
				id_token_signing_alg_values_supported: ['RS256']
			});
		}
		if (req.url === '/jwks') {
			return json({ keys: [{ ...this.#keys.publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
		}
		if (req.url === '/token') {
			this.tokenRequests++;
			let raw = '';
			for await (const chunk of req) raw += chunk;
			const form = new URLSearchParams(raw);
			const verifier = form.get('code_verifier') ?? '';
			if (createHash('sha256').update(verifier).digest('base64url') !== this.challenge) {
				res.statusCode = 400;
				return json({ error: 'invalid_grant' });
			}
			return json({
				access_token: 'at',
				token_type: 'Bearer',
				id_token: this.#idToken(this.nonce)
			});
		}
		res.statusCode = 404;
		res.end();
	}

	nonce: string | undefined;
}

describe('OpenIdClient against a fake issuer', () => {
	const provider = new FakeIssuer();
	beforeAll(() => provider.start());
	afterAll(() => provider.stop());

	const client = () =>
		new OpenIdClient({
			issuer: provider.issuer,
			clientId: 'client-id',
			clientSecret: 'secret',
			name: null
		});

	/** Starts a sign-in and returns what the provider would send back to the callback. */
	async function begin(oidc: OpenIdClient) {
		const { url, transaction } = await oidc.authorizationUrl(REDIRECT);
		const params = new URL(url).searchParams;
		provider.challenge = params.get('code_challenge')!;
		provider.nonce = params.get('nonce')!;
		return { url: new URL(url), params, transaction };
	}
	const callback = (state: string) => new URL(`${REDIRECT}?code=abc&state=${state}`);

	it('builds a PKCE authorization request and verifies the returned ID token', async () => {
		provider.claims = {
			email: 'ada@example.com',
			email_verified: true,
			name: 'Ada',
			preferred_username: 'ada'
		};
		const oidc = client();
		const { url, params, transaction } = await begin(oidc);
		expect(url.origin + url.pathname).toBe(`${provider.issuer}/authorize`);
		expect(params.get('code_challenge_method')).toBe('S256');
		expect(params.get('redirect_uri')).toBe(REDIRECT);
		expect(params.get('state')).toBe(transaction.state);
		expect(await oidc.exchange(callback(transaction.state), transaction)).toEqual({
			issuer: provider.issuer,
			subject: 'subject-1',
			email: 'ada@example.com',
			emailVerified: true,
			name: 'Ada',
			preferredUsername: 'ada'
		});
	});

	it('rejects a callback whose state is not the one sent', async () => {
		const oidc = client();
		const { transaction } = await begin(oidc);
		await expect(oidc.exchange(callback('forged'), transaction)).rejects.toThrow();
	});

	it('rejects an ID token with another nonce', async () => {
		const oidc = client();
		const { transaction } = await begin(oidc);
		provider.nonce = 'someone-elses';
		await expect(oidc.exchange(callback(transaction.state), transaction)).rejects.toThrow();
	});

	it('does not count a string email_verified as verified', async () => {
		provider.claims = { email: 'a@example.com', email_verified: 'true' };
		const oidc = client();
		const { transaction } = await begin(oidc);
		expect((await oidc.exchange(callback(transaction.state), transaction)).emailVerified).toBe(
			false
		);
	});

	it('reports an unreachable provider and retries discovery on the next call', async () => {
		const oidc = new OpenIdClient({
			issuer: 'http://127.0.0.1:1',
			clientId: 'c',
			clientSecret: 's',
			name: null
		});
		await expect(oidc.authorizationUrl(REDIRECT)).rejects.toBeInstanceOf(OidcUnavailableError);
		await expect(oidc.authorizationUrl(REDIRECT)).rejects.toBeInstanceOf(OidcUnavailableError);
	});
});

describe('UserService.loginWithOidc', () => {
	const claims = (extra: Partial<OidcClaims> = {}): OidcClaims => ({
		issuer: 'https://idp.test',
		subject: 'sub-1',
		email: 'ada@example.com',
		emailVerified: true,
		name: 'Ada',
		preferredUsername: null,
		...extra
	});

	async function setup() {
		const ctx = await testApp();
		await run(ctx.app.db, 'DELETE FROM teams');
		await run(ctx.app.db, 'DELETE FROM users');
		return ctx;
	}
	const usersNamed = (db: Parameters<typeof all>[0]) =>
		all<{ id: string; name: string; email: string | null; email_verified_at: string | null }>(
			db,
			'SELECT id, name, email, email_verified_at FROM users ORDER BY name'
		);

	it('creates a verified user with a personal team for a new identity', async () => {
		const { app } = await setup();
		const login = await app.users.loginWithOidc(claims());
		const [user] = await usersNamed(app.db);
		expect(login.userId).toBe(user.id);
		expect(user).toMatchObject({ name: 'Ada', email: 'ada@example.com' });
		expect(user.email_verified_at).not.toBeNull();
		expect(
			await all(
				app.db,
				`SELECT 1 FROM team_members m JOIN teams t ON t.id = m.team_id
				 WHERE m.user_id = :id AND t.is_personal = 1 AND m.role = 'owner'`,
				{ id: user.id }
			)
		).toHaveLength(1);
		expect(await app.users.viewerFor(login.token)).toMatchObject({ userId: user.id });
	});

	it('signs the same identity in again without a second user', async () => {
		const { app } = await setup();
		const first = await app.users.loginWithOidc(claims());
		const second = await app.users.loginWithOidc(claims({ email: 'changed@example.com' }));
		expect(second.userId).toBe(first.userId);
		expect(await usersNamed(app.db)).toHaveLength(1);
	});

	it('keeps an unverified address out of the account and does not link by it', async () => {
		const { app } = await setup();
		const first = await app.users.loginWithOidc(claims({ subject: 'a' }));
		const second = await app.users.loginWithOidc(
			claims({ subject: 'b', emailVerified: false, name: 'Mallory' })
		);
		expect(second.userId).not.toBe(first.userId);
		const mallory = (await usersNamed(app.db)).find((u) => u.name === 'Mallory')!;
		expect(mallory).toMatchObject({ email: null, email_verified_at: null });
	});

	it('links a verified address to the verified user that owns it and keeps the password', async () => {
		const { app, user } = await setup();
		const { user: existing } = await app.users.createUser({
			email: 'ada@example.com',
			name: 'Ada',
			passwordHash: 'hash',
			verified: true
		});
		const login = await app.users.loginWithOidc(claims());
		expect(login.userId).toBe(existing.id);
		expect(
			(await one<{ password_hash: string }>(
				app.db,
				'SELECT password_hash FROM users WHERE id = :id',
				{
					id: existing.id
				}
			))!.password_hash
		).toBe('hash');
		expect(user).toBeDefined();
	});

	it('takes over an unverified account: password, sessions and mail links are gone, then it is linked', async () => {
		const { app, mailer } = await setup();
		await app.users.signup(
			{ name: 'Ada', email: 'ada@example.com', password: 'a long password' },
			{ baseUrl: 'http://briefline.test', ip: '1.1.1.1' }
		);
		await app.users.idle();
		const link = mailer.linkTo('ada@example.com')!;
		const [existing] = await usersNamed(app.db);
		await run(
			app.db,
			`INSERT INTO login_sessions (token_hash, user_id, expires_at, created_at)
			 VALUES ('h', :id, '2999-01-01', '2026-01-01')`,
			{ id: existing.id }
		);
		const login = await app.users.loginWithOidc(claims());
		expect(login.userId).toBe(existing.id);
		const row = (await one<{ password_hash: string | null; email_verified_at: string | null }>(
			app.db,
			'SELECT password_hash, email_verified_at FROM users WHERE id = :id',
			{ id: existing.id }
		))!;
		expect(row.password_hash).toBeNull();
		expect(row.email_verified_at).not.toBeNull();
		expect(await all(app.db, `SELECT 1 FROM login_sessions WHERE token_hash = 'h'`)).toEqual([]);
		expect(await app.users.verifyEmail(link.split('/').pop()!)).toBe(false);
		expect(await all(app.db, 'SELECT 1 FROM user_identities')).toHaveLength(1);
		await expect(
			app.users.login({ email: 'ada@example.com', password: 'a long password' }, {})
		).rejects.toMatchObject({ status: 401 });
	});

	it('derives a valid name from the claims', async () => {
		const { app } = await setup();
		const named = async (extra: Partial<OidcClaims>, subject: string) => {
			const { userId } = await app.users.loginWithOidc(claims({ subject, email: null, ...extra }));
			return (await one<{ name: string }>(app.db, 'SELECT name FROM users WHERE id = :userId', {
				userId
			}))!.name;
		};
		expect(await named({ name: 'Dr: Ada', preferredUsername: 'ada' }, '1')).toBe('Dr Ada');
		expect(await named({ name: null, preferredUsername: 'grace' }, '2')).toBe('grace');
		expect(await named({ name: ':', preferredUsername: null }, '3')).toBe('user');
		expect(await named({ name: 'x'.repeat(80) }, '4')).toBe('x'.repeat(60));
	});

	it('uses the address local part when there is no name', async () => {
		const { app } = await setup();
		const { userId } = await app.users.loginWithOidc(
			claims({ name: null, email: 'linus@example.com' })
		);
		expect((await app.users.viewerOf(userId))!.name).toBe('linus');
	});
});
