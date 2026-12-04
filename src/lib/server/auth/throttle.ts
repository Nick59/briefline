/** Counts attempts per key inside a sliding window, in memory: a restart forgives everyone. */
export class LoginThrottle {
	readonly #hits = new Map<string, number[]>();

	constructor(
		private readonly clock: () => number = Date.now,
		private readonly max = 5,
		private readonly windowMs = 15 * 60_000
	) {}

	#recent(key: string): number[] {
		const cutoff = this.clock() - this.windowMs;
		const recent = (this.#hits.get(key) ?? []).filter((at) => at > cutoff);
		if (recent.length) this.#hits.set(key, recent);
		else this.#hits.delete(key);
		return recent;
	}

	get size(): number {
		return this.#hits.size;
	}

	blocked(key: string): boolean {
		return this.#recent(key).length >= this.max;
	}

	record(key: string): void {
		this.#hits.set(key, [...this.#recent(key), this.clock()]);
	}

	/** Drops every expired key; `#recent` only forgets the key it is asked about. */
	purge(): void {
		for (const key of [...this.#hits.keys()]) this.#recent(key);
	}

	reset(key: string): void {
		this.#hits.delete(key);
	}
}
