import type { RequestHandler } from './$types';
import { authorizationServerMetadata } from '#lib/server/modules/oauth/metadata.ts';
import { baseUrl } from '#lib/server/runtime.ts';

export const GET: RequestHandler = ({ url }) =>
	Response.json(authorizationServerMetadata(baseUrl(url)));
