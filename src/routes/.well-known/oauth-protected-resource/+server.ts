import type { RequestHandler } from './$types';
import { protectedResourceMetadata } from '#lib/server/modules/oauth/metadata.ts';
import { baseUrl } from '#lib/server/runtime.ts';

export const GET: RequestHandler = ({ url }) =>
	Response.json(protectedResourceMetadata(baseUrl(url)));
