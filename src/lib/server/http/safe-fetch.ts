import { lookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { isBlockedAddress } from './ip-class.ts';

export interface SafeFetchOptions {
	/** CIMD documents are https only; ticketing also allows http. */
	httpsOnly?: boolean;
	/** Hostnames that may resolve to private addresses. */
	allowPrivate?: (hostname: string) => boolean;
	timeoutMs?: number;
	maxBytes?: number;
}

export class SafeFetchError extends Error {}

/** `BRIEFLINE_ALLOW_PRIVATE_FETCH`: `true` for every host, or a comma-separated list of hostnames. */
export function parseAllowPrivate(value: string | undefined): (hostname: string) => boolean {
	const list = (value ?? '')
		.split(',')
		.map((h) => h.trim().toLowerCase())
		.filter(Boolean);
	if (list.includes('true')) return () => true;
	return (hostname) => list.includes(hostname.toLowerCase());
}

const NO_BODY = new Set([101, 204, 205, 304]);

/**
 * A fetch that refuses internal addresses. The connection goes to the address that was checked
 * (the `lookup` hook), so a second DNS answer cannot redirect it. Redirects are errors.
 */
export function createSafeFetch({
	httpsOnly = false,
	allowPrivate = () => false,
	timeoutMs = 10_000,
	maxBytes = 5 * 1024 * 1024
}: SafeFetchOptions = {}): typeof fetch {
	return (async (input: string | URL | Request, init: RequestInit = {}) => {
		const url = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input));
		if (url.protocol !== 'https:' && (httpsOnly || url.protocol !== 'http:'))
			throw new SafeFetchError(`Only ${httpsOnly ? 'https' : 'http and https'} URLs are allowed`);
		const hostname = url.hostname.replace(/^\[|\]$/g, '');
		const permitted = allowPrivate(hostname);
		if (isIP(hostname) && !permitted && isBlockedAddress(hostname))
			throw new SafeFetchError('The address is not allowed');

		const checkedLookup = ((
			name: string,
			options: { all?: boolean },
			callback: (...args: unknown[]) => void
		) => {
			lookup(name, { all: true }, (error, addresses) => {
				if (error) return callback(error);
				if (!permitted && addresses.some((a) => isBlockedAddress(a.address)))
					return callback(new SafeFetchError('The address is not allowed'));
				if (options.all) return callback(null, addresses);
				callback(null, addresses[0].address, addresses[0].family);
			});
		}) as never;

		const signal = AbortSignal.any(
			[AbortSignal.timeout(timeoutMs), init.signal].filter(Boolean) as AbortSignal[]
		);
		const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
		const headers = Object.fromEntries(new Headers(init.headers));
		return await new Promise<Response>((resolve, reject) => {
			const req = send(
				url,
				{ method: init.method ?? 'GET', headers, lookup: checkedLookup, signal },
				(res) => {
					const status = res.statusCode ?? 0;
					if (status >= 300 && status < 400) {
						res.destroy();
						return reject(new SafeFetchError(`Redirects are not followed (HTTP ${status})`));
					}
					const chunks: Buffer[] = [];
					let size = 0;
					res.on('data', (chunk: Buffer) => {
						size += chunk.length;
						if (size > maxBytes) {
							res.destroy(new SafeFetchError('The response is too large'));
						} else chunks.push(chunk);
					});
					res.on('error', reject);
					res.on('end', () => {
						const responseHeaders = new Headers();
						for (let i = 0; i < res.rawHeaders.length; i += 2)
							responseHeaders.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
						resolve(
							new Response(NO_BODY.has(status) ? null : Buffer.concat(chunks), {
								status,
								headers: responseHeaders
							})
						);
					});
				}
			);
			req.on('error', reject);
			req.end(init.body as string | undefined);
		});
	}) as typeof fetch;
}
