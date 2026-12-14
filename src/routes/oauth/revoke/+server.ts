import type { RequestHandler } from './$types';
import { formParams } from '#lib/server/http/oauth.ts';
import { app } from '#lib/server/runtime.ts';

export const POST: RequestHandler = async ({ request }) => {
	const token = (await formParams(request))('token');
	await app().oauth.revoke(typeof token === 'string' ? token : undefined);
	return new Response(null, { status: 200 });
};
