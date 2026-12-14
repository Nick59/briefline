import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { request as playwrightRequest, type Page } from '@playwright/test';
import { BASE_URL, TOKEN_FILE } from './env.ts';

export const REDIRECT_URI = 'http://127.0.0.1:53682/callback';

export interface Tokens {
	access_token: string;
	refresh_token: string;
	client_id: string;
}

export const bearerHeaders = () => ({
	authorization: `Bearer ${(JSON.parse(readFileSync(TOKEN_FILE, 'utf8')) as Tokens).access_token}`
});

export async function registerClient(name: string): Promise<string> {
	const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
	const response = await api.post('/oauth/register', {
		data: { client_name: name, redirect_uris: [REDIRECT_URI] }
	});
	const body = (await response.json()) as { client_id: string };
	await api.dispose();
	return body.client_id;
}

export const pkce = () => {
	const verifier = randomBytes(32).toString('base64url');
	return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};

export const authorizeUrl = (clientId: string, challenge: string) => {
	const url = new URL('/oauth/authorize', BASE_URL);
	url.search = new URLSearchParams({
		response_type: 'code',
		client_id: clientId,
		redirect_uri: REDIRECT_URI,
		state: 'e2e-state',
		code_challenge: challenge,
		code_challenge_method: 'S256'
	}).toString();
	return url.href;
};

/** Approves on the consent page as the signed-in page and returns the redirect the client would receive. */
export async function approve(page: Page, url: string): Promise<URL> {
	// A real listener on the loopback address lets the redirect finish with a page, so a later goto
	// cannot be interrupted by a browser error page that is still loading.
	let received!: (url: URL) => void;
	const redirected = new Promise<URL>((resolve) => (received = resolve));
	const target = new URL(REDIRECT_URI);
	const server = createServer((request, response) => {
		received(new URL(request.url ?? '/', target.origin));
		response.writeHead(200, { 'content-type': 'text/html' }).end('Connected');
	});
	await new Promise<void>((resolve) =>
		server.listen(Number(target.port), target.hostname, resolve)
	);
	try {
		await page.goto(url);
		await page.getByRole('button', { name: 'Approve' }).click();
		const redirect = await redirected;
		await page.waitForURL((current) => current.href.startsWith(REDIRECT_URI));
		return redirect;
	} finally {
		await new Promise((resolve) => server.close(resolve));
	}
}

export async function exchange(clientId: string, code: string, verifier: string): Promise<Tokens> {
	const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
	const response = await api.post('/oauth/token', {
		form: {
			grant_type: 'authorization_code',
			client_id: clientId,
			code,
			redirect_uri: REDIRECT_URI,
			code_verifier: verifier
		}
	});
	const body = (await response.json()) as Tokens;
	await api.dispose();
	return { ...body, client_id: clientId };
}

/** Registers a client and runs the whole authorization-code flow for the signed-in page. */
export async function connectApp(page: Page, name: string): Promise<Tokens> {
	const clientId = await registerClient(name);
	const { verifier, challenge } = pkce();
	const redirect = await approve(page, authorizeUrl(clientId, challenge));
	return await exchange(clientId, redirect.searchParams.get('code')!, verifier);
}
