const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_TOKEN_LENGTH = 2048;

export async function verifyTurnstile(
	secret: string,
	token: unknown,
	opts: { ip: string; hostname: string; action: string },
	fetchImpl: typeof fetch = fetch
): Promise<boolean> {
	if (typeof token !== 'string' || !token || token.length > MAX_TOKEN_LENGTH) return false;
	try {
		const res = await fetchImpl(VERIFY_URL, {
			method: 'POST',
			body: new URLSearchParams({ secret, response: token, remoteip: opts.ip }),
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) return false;
		const reply = (await res.json()) as { success?: unknown; action?: unknown; hostname?: unknown };
		return (
			reply.success === true && reply.action === opts.action && reply.hostname === opts.hostname
		);
	} catch {
		return false;
	}
}
