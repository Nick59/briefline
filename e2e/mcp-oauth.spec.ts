import { expect, test } from '@playwright/test';
import { BASE_URL } from './env.ts';
import { completeSignup, requestSignupLink } from './mail.ts';
import {
	REDIRECT_URI,
	approve,
	authorizeUrl,
	exchange,
	pkce,
	registerClient,
	type Tokens
} from './oauth.ts';

const initialize = {
	jsonrpc: '2.0',
	id: 1,
	method: 'initialize',
	params: {
		protocolVersion: '2025-06-18',
		capabilities: {},
		clientInfo: { name: 'e2e', version: '1' }
	}
};

test('an MCP client connects with OAuth and loses access when the app is revoked', async ({
	page,
	playwright
}, testInfo) => {
	const name = `E2E ${testInfo.project.name} ${Date.now()}`;
	const api = await playwright.request.newContext({ baseURL: BASE_URL });
	const call = (tokens?: Tokens) =>
		api.post('/mcp', {
			data: initialize,
			headers: tokens ? { authorization: `Bearer ${tokens.access_token}` } : {}
		});

	const challenge = await call();
	expect(challenge.status()).toBe(401);
	expect(challenge.headers()['www-authenticate']).toBe(
		`Bearer resource_metadata="${BASE_URL}/.well-known/oauth-protected-resource", scope="mcp"`
	);
	const metadata = await (await api.get('/.well-known/oauth-protected-resource')).json();
	expect(metadata).toMatchObject({
		resource: `${BASE_URL}/mcp`,
		authorization_servers: [BASE_URL]
	});
	expect(await (await api.get('/.well-known/oauth-authorization-server')).json()).toMatchObject({
		code_challenge_methods_supported: ['S256']
	});

	const clientId = await registerClient(name);
	const { verifier, challenge: codeChallenge } = pkce();
	const redirect = await approve(page, authorizeUrl(clientId, codeChallenge));
	expect(redirect.searchParams.get('state')).toBe('e2e-state');
	const tokens = await exchange(clientId, redirect.searchParams.get('code')!, verifier);

	const connected = await call(tokens);
	expect(connected.status()).toBe(200);
	expect((await connected.json()).result.serverInfo).toBeTruthy();

	// The first-run profile dialog would cover the page.
	await api.put('/api/v1/profile', {
		headers: { authorization: `Bearer ${tokens.access_token}` },
		data: { role: 'developer', codingLevel: 'expert' }
	});
	await page.goto('/settings/apps');
	// Dev-mode hydration finishes after network idle; earlier clicks are lost.
	await page.waitForLoadState('networkidle');
	const row = page.getByTestId('grant').filter({ hasText: name });
	await expect(row).toHaveCount(1);
	await row.getByRole('button', { name: 'Revoke' }).click();
	await page
		.getByRole('dialog', { name: `Revoke ${name}?` })
		.getByRole('button', { name: 'Revoke' })
		.click();
	await expect(row).toHaveCount(0);

	const revoked = await call(tokens);
	expect(revoked.status()).toBe(401);
	expect(revoked.headers()['www-authenticate']).toContain('error="invalid_token"');
	await api.dispose();
});

test('the consent page refuses an unregistered redirect address without redirecting', async ({
	page
}) => {
	const clientId = await registerClient('E2E bad redirect');
	const url = new URL(authorizeUrl(clientId, pkce().challenge));
	url.searchParams.set('redirect_uri', 'https://evil.example/callback');
	await page.goto(url.href);
	await expect(page.getByText('Cannot connect this application')).toBeVisible();
	expect(page.url()).toContain('/oauth/authorize');
});

test('an unknown person sent to authorize registers by mail and lands back on it', async ({
	browser
}, testInfo) => {
	const context = await browser.newContext({
		baseURL: BASE_URL,
		storageState: { cookies: [], origins: [] }
	});
	const page = await context.newPage();
	const user = {
		name: 'Newcomer',
		email: `mcp-${testInfo.project.name}-${Date.now()}@e2e.test`,
		password: 'mcp long password'
	};
	const clientId = await registerClient('E2E new person');
	await page.goto(authorizeUrl(clientId, pkce().challenge));
	await page.waitForURL(/\/login\?next=/);
	await requestSignupLink(page, user.email);
	await completeSignup(page, user);
	await page.waitForURL(/\/oauth\/authorize\?/);
	await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible();
	await context.close();
});

test('a registration stores nothing until a user approves it, and a tampered client_id is refused', async ({
	page,
	playwright
}) => {
	const api = await playwright.request.newContext({ baseURL: BASE_URL });
	const refresh = async (clientId: string) =>
		await api.post('/oauth/token', {
			form: { grant_type: 'refresh_token', refresh_token: 'x', client_id: clientId }
		});

	const clientId = await registerClient('E2E junk');
	const unknown = await refresh(clientId);
	expect(unknown.status()).toBe(401);
	expect((await unknown.json()).error).toBe('invalid_client');

	await page.goto(authorizeUrl(clientId, pkce().challenge));
	await expect(page.getByTestId('unverified')).toBeVisible();
	await expect(page.getByTestId('grant-scope')).toContainText('full read and write access');

	const tampered = clientId.slice(0, -3) + (clientId.endsWith('AAA') ? 'BBB' : 'AAA');
	await page.goto(authorizeUrl(tampered, pkce().challenge));
	await expect(page.getByText('Cannot connect this application')).toBeVisible();

	const { verifier, challenge } = pkce();
	const redirect = await approve(page, authorizeUrl(clientId, challenge));
	const tokens = await exchange(clientId, redirect.searchParams.get('code')!, verifier);
	const stored = await api.post('/oauth/token', {
		form: { grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId }
	});
	expect(stored.status()).toBe(200);
	await api.dispose();
});

test('a loopback client that cannot be reached gets a link to paste, and its code works', async ({
	page
}) => {
	const clientId = await registerClient('E2E pasted link');
	const { verifier, challenge } = pkce();
	await page.goto(authorizeUrl(clientId, challenge));
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Get a link to paste instead' }).click();
	const field = page.getByLabel('Callback link');
	await expect(field).toBeVisible();
	const link = new URL(await field.inputValue());
	expect(link.href.startsWith(REDIRECT_URI)).toBe(true);
	expect(link.searchParams.get('state')).toBe('e2e-state');
	const tokens = await exchange(clientId, link.searchParams.get('code')!, verifier);
	expect(tokens.access_token).toBeTruthy();
});

test('a link is never shown for a redirect address that is not on this computer', async ({
	page
}) => {
	const api = page.context().request;
	const registration = await api.post('/oauth/register', {
		data: { client_name: 'E2E remote redirect', redirect_uris: ['https://app.example/callback'] }
	});
	const { client_id: clientId } = (await registration.json()) as { client_id: string };
	const response = await api.post('/oauth/authorize?/approveLink', {
		headers: { origin: BASE_URL, 'x-sveltekit-action': 'true' },
		form: {
			response_type: 'code',
			client_id: clientId,
			redirect_uri: 'https://app.example/callback',
			state: 'e2e-state',
			code_challenge: pkce().challenge,
			code_challenge_method: 'S256'
		}
	});
	const body = await response.text();
	expect(body).toContain('only be shown for an application on your own computer');
	expect(body).not.toContain('callbackUrl');
});
