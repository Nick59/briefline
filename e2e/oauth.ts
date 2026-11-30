import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
	// Nothing listens on the loopback address; the browser's failed navigation is the capture.
	const redirected = page.waitForRequest((request) => request.url().startsWith(REDIRECT_URI));
	await page.goto(url);
	await page.getByRole('button', { name: 'Approve' }).click();
	return new URL((await redirected).url());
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
