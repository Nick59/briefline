import type { RequestHandler } from './$types';
import { clientIp, formParams, jsonNoStore, oauthFailure } from '#lib/server/http/oauth.ts';
import { app, baseUrl } from '#lib/server/runtime.ts';

export const POST: RequestHandler = async (event) => {
	try {
		const params = await formParams(event.request);
		return jsonNoStore(await app().oauth.token(params, baseUrl(event.url), clientIp(event)));
	} catch (error) {
		return oauthFailure(error);
	}
};
