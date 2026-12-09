import type { RequestHandler } from './$types';
import { buildOpenApi } from '#lib/server/api/openapi.ts';
import { baseUrl } from '#lib/server/runtime.ts';

export const GET: RequestHandler = ({ url }) => Response.json(buildOpenApi(baseUrl(url)));
