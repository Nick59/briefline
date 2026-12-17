import { describe, expect, it, vi } from 'vitest';
import { verifyTurnstile } from './turnstile.ts';

const opts = { ip: '1.2.3.4', hostname: 'briefline.example', action: 'login' };
const reply = (body: unknown, status = 200) =>
	vi.fn(async () => new Response(JSON.stringify(body), { status }));
const good = { success: true, action: 'login', hostname: 'briefline.example' };
const verify = (f: typeof fetch, token: unknown = 'tok') => verifyTurnstile('sec', token, opts, f);

describe('verifyTurnstile', () => {
	it('accepts a successful reply and sends secret, response and remoteip', async () => {
		const f = reply(good);
		expect(await verify(f as unknown as typeof fetch)).toBe(true);
		const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
		const body = init.body as URLSearchParams;
		expect(body.get('secret')).toBe('sec');
		expect(body.get('response')).toBe('tok');
		expect(body.get('remoteip')).toBe('1.2.3.4');
	});

	it.each([
		['wrong action', { ...good, action: 'other' }],
		['wrong hostname', { ...good, hostname: 'evil.example' }],
		['success false', { ...good, success: false }]
	])('rejects %s', async (_, body) => {
		expect(await verify(reply(body) as unknown as typeof fetch)).toBe(false);
	});

	it('rejects a missing token without a network call', async () => {
		const f = reply(good);
		expect(await verify(f as unknown as typeof fetch, null)).toBe(false);
		expect(await verify(f as unknown as typeof fetch, '')).toBe(false);
		expect(f).not.toHaveBeenCalled();
	});

	it('rejects a token that is too long without a network call', async () => {
		const f = reply(good);
		expect(await verify(f as unknown as typeof fetch, 'x'.repeat(2049))).toBe(false);
		expect(f).not.toHaveBeenCalled();
	});

	it('rejects when fetch throws or the status is not OK', async () => {
		const boom = vi.fn(async () => {
			throw new Error('down');
		});
		expect(await verify(boom as unknown as typeof fetch)).toBe(false);
		expect(await verify(reply(good, 500) as unknown as typeof fetch)).toBe(false);
	});
});
