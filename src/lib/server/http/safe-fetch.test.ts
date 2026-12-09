import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSafeFetch, parseAllowPrivate } from './safe-fetch.ts';

let server: Server;
let base: string;

beforeAll(async () => {
	server = createServer((req, res) => {
		if (req.url === '/redirect') res.writeHead(302, { location: 'http://169.254.169.254/' }).end();
		else if (req.url === '/big') res.end('x'.repeat(2000));
		else if (req.url === '/slow') setTimeout(() => res.end('late'), 2000).unref();
		else if (req.url === '/empty') res.writeHead(204).end();
		else req.pipe(res.writeHead(200, { 'content-type': 'application/json' }));
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
	server.closeAllConnections();
	server.close();
});

const open = (options = {}) => createSafeFetch({ allowPrivate: () => true, ...options });

describe('safe fetch', () => {
	it('refuses a loopback address by default, literal or resolved', async () => {
		await expect(createSafeFetch()(`${base}/x`)).rejects.toThrow('not allowed');
		const port = new URL(base).port;
		await expect(createSafeFetch()(`http://localhost:${port}/x`)).rejects.toThrow('not allowed');
	});

	it('refuses other schemes, and http when https only', async () => {
		await expect(open()('file:///etc/passwd')).rejects.toThrow('http and https');
		await expect(open({ httpsOnly: true })(`${base}/x`)).rejects.toThrow('https');
	});

	it('reaches a private host that is allowed, and sends method and body', async () => {
		const response = await open()(`${base}/echo`, { method: 'POST', body: '{"a":1}' });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ a: 1 });
		expect((await open()(`${base}/empty`)).status).toBe(204);
	});

	it('treats a redirect as an error', async () => {
		await expect(open()(`${base}/redirect`)).rejects.toThrow('Redirects are not followed');
	});

	it('stops reading past the size limit', async () => {
		await expect(open({ maxBytes: 1000 })(`${base}/big`)).rejects.toThrow('too large');
		expect((await open({ maxBytes: 3000 })(`${base}/big`)).status).toBe(200);
	});

	it('gives up after the timeout', async () => {
		await expect(open({ timeoutMs: 100 })(`${base}/slow`)).rejects.toThrow();
	});
});

describe('parseAllowPrivate', () => {
	it('is off by default, per host with a list, and on for every host with true', () => {
		expect(parseAllowPrivate(undefined)('tracker.lan')).toBe(false);
		expect(parseAllowPrivate('Tracker.lan, other')('tracker.LAN')).toBe(true);
		expect(parseAllowPrivate('tracker.lan')('evil.test')).toBe(false);
		expect(parseAllowPrivate('true')('anything')).toBe(true);
	});
});
