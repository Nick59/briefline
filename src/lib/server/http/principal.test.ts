import { describe, expect, it, vi } from 'vitest';
import type { Cookies } from '@sveltejs/kit';
import type { Container } from '../container.ts';
import { apiPrincipal, SESSION_COOKIE } from './principal.ts';

const origin = 'https://briefline.example';
const viewer = { userId: 'owner', name: 'Owner', teamIds: [] };
const url = new URL('/api/v1/projects', origin);

function fixture(method: string, headers?: HeadersInit) {
	const resolveBearer = vi.fn().mockResolvedValue(null);
	const viewerFor = vi.fn().mockResolvedValue(viewer);
	const app = { oauth: { resolveBearer }, users: { viewerFor } } as unknown as Container;
	const cookies = { get: vi.fn().mockReturnValue('session') } as unknown as Cookies;
	const request = new Request(url, { method, headers });
	return {
		resolveBearer,
		viewerFor,
		cookies,
		authenticate: (allowSession = true) =>
			apiPrincipal(app, { request, cookies, url }, origin, allowSession)
	};
}

describe('API authentication', () => {
	it.each(['GET', 'HEAD', 'OPTIONS'])(
		'accepts a login session for %s without Origin',
		async (method) => {
			const { authenticate, cookies, viewerFor, resolveBearer } = fixture(method);
			expect(await authenticate()).toEqual({ viewer, auth: 'session' });
			expect(cookies.get).toHaveBeenCalledWith(SESSION_COOKIE);
			expect(viewerFor).toHaveBeenCalledWith('session');
			expect(resolveBearer).not.toHaveBeenCalled();
		}
	);

	it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
		'requires the exact Origin for session %s',
		async (method) => {
			for (const value of [undefined, 'null', 'https://elsewhere.example']) {
				const headers = value === undefined ? undefined : { origin: value };
				const result = await fixture(method, headers).authenticate();
				expect(result).toBeInstanceOf(Response);
				expect((result as Response).status).toBe(403);
			}
			expect(await fixture(method, { origin }).authenticate()).toEqual({ viewer, auth: 'session' });
		}
	);

	it.each(['', 'Basic invalid', 'Bearer invalid'])(
		'does not use a session with Authorization %j',
		async (authorization) => {
			const { authenticate, viewerFor } = fixture('GET', { authorization });
			const result = await authenticate();
			expect((result as Response).status).toBe(401);
			expect(viewerFor).not.toHaveBeenCalled();
		}
	);

	it('accepts a valid bearer mutation without Origin', async () => {
		const { authenticate, resolveBearer, viewerFor } = fixture('PUT', {
			authorization: 'Bearer good'
		});
		resolveBearer.mockResolvedValue(viewer);
		expect(await authenticate()).toEqual({ viewer, auth: 'bearer' });
		expect(viewerFor).not.toHaveBeenCalled();
	});

	it('requires a bearer token when sessions are disallowed', async () => {
		const { authenticate, viewerFor } = fixture('POST', { origin });
		const result = await authenticate(false);
		expect((result as Response).status).toBe(401);
		expect(viewerFor).not.toHaveBeenCalled();
	});
});
