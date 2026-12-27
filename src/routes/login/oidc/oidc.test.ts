import type { Cookies } from '@sveltejs/kit';
import { expect, it, vi } from 'vitest';
import { GET as start } from './+server.ts';
import { GET as callback } from './callback/+server.ts';

const providerUrl = 'https://provider.test/authorize';
const expiresAt = new Date('2030-01-01T00:00:00Z');

vi.mock('#lib/server/runtime.ts', async () => {
	const { createSecretBox } = await import('#lib/server/crypto/secrets.ts');
	return {
		baseUrl: (url: URL) => url.origin,
		app: () => ({
			oidc: {
				authorizationUrl: async () => ({
					url: providerUrl,
					transaction: { state: 'state', nonce: 'nonce', verifier: 'verifier' }
				}),
				exchange: async () => ({ subject: 'user-id' })
			},
			secrets: createSecretBox(Buffer.alloc(32, 7).toString('base64')),
			users: { loginWithOidc: async () => ({ token: 'session-token', expiresAt }) }
		})
	};
});

it.each([
	{ choice: 'checked', query: '&rememberMe=on', expiry: { expires: expiresAt } },
	{ choice: 'unchecked', query: '', expiry: {} }
])('sets the session cookie with Remember me $choice', async ({ query, expiry }) => {
	const store = new Map<string, string>();
	const set = vi.fn((name: string, value: string) => void store.set(name, value));
	const cookies = {
		get: (name: string) => store.get(name),
		set,
		delete: (name: string) => void store.delete(name)
	} as unknown as Cookies;

	const startUrl = new URL('/login/oidc?next=%2Fprojects' + query, 'https://briefline.test');
	await expect(
		start({ url: startUrl, cookies } as Parameters<typeof start>[0])
	).rejects.toMatchObject({
		status: 303,
		location: providerUrl
	});

	const callbackUrl = new URL('/login/oidc/callback?code=code&state=state', startUrl);
	await expect(
		callback({ url: callbackUrl, cookies } as Parameters<typeof callback>[0])
	).rejects.toMatchObject({
		status: 303,
		location: '/projects'
	});

	expect(set).toHaveBeenLastCalledWith('briefline_session', 'session-token', {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: true,
		...expiry
	});
});
