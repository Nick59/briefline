import { z } from 'zod';
import { SESSION_COOKIE } from '../http/principal.ts';
import { operations } from './operations/index.ts';
import { pathParams } from './operation.ts';

type JsonSchema = Record<string, unknown> & {
	properties?: Record<string, JsonSchema>;
	required?: string[];
};

export function toJsonSchema(schema: z.ZodType): JsonSchema {
	const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
	delete json.$schema;
	return json;
}

function withoutKeys(schema: JsonSchema, keys: string[]): JsonSchema {
	const properties = Object.fromEntries(
		Object.entries(schema.properties ?? {}).filter(([k]) => !keys.includes(k))
	);
	const required = (schema.required ?? []).filter((k) => !keys.includes(k));
	return { ...schema, properties, ...(required.length ? { required } : { required: undefined }) };
}

export function buildOpenApi(origin: string) {
	const paths: Record<string, Record<string, unknown>> = {};
	for (const op of operations) {
		const schema = toJsonSchema(op.input);
		const params = pathParams(op.path);
		const rest = withoutKeys(schema, params);
		const isQuery = op.method === 'GET' || op.method === 'DELETE';

		const parameters = [
			...params.map((name) => ({
				name,
				in: 'path',
				required: true,
				schema: schema.properties?.[name] ?? { type: 'string' }
			})),
			...(isQuery
				? Object.entries(rest.properties ?? {}).map(([name, s]) => ({
						name,
						in: 'query',
						required: rest.required?.includes(name) ?? false,
						schema: s
					}))
				: []),
			{
				name: 'X-Actor',
				in: 'header',
				required: false,
				schema: { type: 'string' },
				description: 'Agent name in repo:name format for bearer-authenticated requests'
			}
		];

		paths[`/api/v1${op.path}`] ??= {};
		paths[`/api/v1${op.path}`][op.method.toLowerCase()] = {
			operationId: op.name,
			tags: [op.tag],
			summary: op.summary,
			description: op.description,
			parameters,
			...(isQuery
				? {}
				: { requestBody: { required: true, content: { 'application/json': { schema: rest } } } }),
			responses: {
				[String(op.successStatus ?? 200)]: {
					description: 'Success',
					content: { 'application/json': op.output ? { schema: toJsonSchema(op.output) } : {} }
				},
				'400': { $ref: '#/components/responses/Error' },
				'401': { $ref: '#/components/responses/Error' },
				'403': { $ref: '#/components/responses/Error' },
				'404': { $ref: '#/components/responses/Error' }
			}
		};
	}

	return {
		openapi: '3.1.0',
		info: {
			title: 'AI Project Manager API',
			version: '1.0.0',
			description:
				'Projects contain epics, which contain tasks that move through dev, test and deploy stages. An Authorization header selects bearer authentication. The dashboard can use its login session with a same-origin Origin header on writes. MCP tools at /mcp use OAuth.'
		},
		servers: [{ url: origin }],
		security: [{ oauth2: ['mcp'] }, { bearer: [] }, { sessionCookie: [] }],
		components: {
			securitySchemes: {
				oauth2: {
					type: 'oauth2',
					description:
						'Calls act as the person who approved the client. Clients register at /oauth/register.',
					flows: {
						authorizationCode: {
							authorizationUrl: `${origin}/oauth/authorize`,
							tokenUrl: `${origin}/oauth/token`,
							refreshUrl: `${origin}/oauth/token`,
							scopes: { mcp: 'Full access to all the teams of the signed-in person' }
						}
					}
				},
				bearer: {
					type: 'http',
					scheme: 'bearer',
					description: `An OAuth access token issued for ${origin}/mcp`
				},
				sessionCookie: {
					type: 'apiKey',
					in: 'cookie',
					name: SESSION_COOKIE,
					description: 'Dashboard login session. Writes require a same-origin Origin header.'
				}
			},
			responses: {
				Error: {
					description: 'Error',
					content: {
						'application/json': {
							schema: {
								type: 'object',
								properties: {
									error: {
										type: 'object',
										properties: {
											code: { type: 'string' },
											message: { type: 'string' },
											issues: { type: 'array' }
										}
									}
								}
							}
						}
					}
				}
			}
		},
		paths
	};
}
