import type { RequestHandler } from './$types';
import { clientIp, jsonNoStore, oauthFailure } from '#lib/server/http/oauth.ts';
import { app } from '#lib/server/runtime.ts';

export const POST: RequestHandler = async (event) => {
	const body: unknown = await event.request.json().catch(() => null);
	try {
		return jsonNoStore(await app().oauth.register(body, clientIp(event)), 201);
	} catch (error) {
		return oauthFailure(error);
	}
};
