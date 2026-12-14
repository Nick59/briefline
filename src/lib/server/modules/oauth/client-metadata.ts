import { z } from 'zod';
import { redirectUriProblem } from './redirect-uri.ts';

export interface ClientMetadata {
	name: string;
	redirectUris: string[];
}

const MAX_TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 500;

const documentSchema = z.object({
	client_id: z.string(),
	client_name: z.string().trim().min(1).max(100).optional(),
	redirect_uris: z.array(z.string()).min(1).max(10)
});

/** Fetches Client ID Metadata Documents and keeps them briefly in memory. */
export class ClientMetadataCache {
	readonly #entries = new Map<string, { value: ClientMetadata; expires: number }>();

	constructor(
		private readonly fetcher: typeof fetch,
		private readonly clock: () => number
	) {}

	async get(url: string): Promise<ClientMetadata> {
		const cached = this.#entries.get(url);
		if (cached && cached.expires > this.clock()) return cached.value;
		const response = await this.fetcher(url, { headers: { accept: 'application/json' } });
		if (!response.ok) throw new Error(`The metadata document answered HTTP ${response.status}`);
		if (!/json/i.test(response.headers.get('content-type') ?? ''))
			throw new Error('The metadata document is not JSON');
		const parsed = documentSchema.parse(await response.json());
		if (parsed.client_id !== url)
			throw new Error('client_id in the metadata document does not match its URL');
		for (const uri of parsed.redirect_uris) {
			const problem = redirectUriProblem(uri);
			if (problem) throw new Error(`${uri} ${problem}`);
		}
		const value = {
			name: parsed.client_name ?? new URL(url).host,
			redirectUris: parsed.redirect_uris
		};
		const ttl = this.#ttl(response.headers.get('cache-control'));
		if (ttl > 0) {
			if (this.#entries.size >= MAX_ENTRIES) this.purge();
			if (this.#entries.size >= MAX_ENTRIES)
				this.#entries.delete(this.#entries.keys().next().value!);
			this.#entries.set(url, { value, expires: this.clock() + ttl });
		}
		return value;
	}

	#ttl(cacheControl: string | null): number {
		if (/no-store|no-cache/i.test(cacheControl ?? '')) return 0;
		const maxAge = cacheControl?.match(/max-age=(\d+)/i)?.[1];
		return maxAge === undefined ? MAX_TTL_MS : Math.min(MAX_TTL_MS, Number(maxAge) * 1000);
	}

	purge() {
		for (const [url, entry] of this.#entries)
			if (entry.expires <= this.clock()) this.#entries.delete(url);
	}
}
