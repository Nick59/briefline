import { z } from 'zod';
import { artifactNameSchema } from '#lib/shared/domain/schemas.ts';
import { spec } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

const doc = z.object({ spec, collection: artifactNameSchema, doc: artifactNameSchema });

// Called by the artifact page and the REST API; kept out of the default MCP tools/list.
export const artifactsOperations: Operation[] = [
	defineOperation({
		name: 'list_artifact_docs',
		method: 'GET',
		path: '/specs/{spec}/data/{collection}',
		tag: 'Artifact data',
		summary: 'List the documents of a collection kept by an HTML artifact',
		description:
			'Each artifact (a spec of kind artifact) has a small document store in Briefline: collections of JSON documents, at most 100 KB each. The artifact itself reads and writes it from its page with window.briefline.db.',
		input: z.object({
			spec,
			collection: artifactNameSchema,
			limit: z.coerce.number().int().min(1).max(500).optional()
		}),
		mcp: { hidden: true },
		run: (app, { spec, collection, limit }) => app.artifacts.list(spec, collection, limit)
	}),
	defineOperation({
		name: 'get_artifact_doc',
		method: 'GET',
		path: '/specs/{spec}/data/{collection}/{doc}',
		tag: 'Artifact data',
		summary: 'Get one document kept by an HTML artifact',
		input: doc,
		mcp: { hidden: true },
		run: (app, { spec, collection, doc }) => app.artifacts.get(spec, collection, doc)
	}),
	defineOperation({
		name: 'set_artifact_doc',
		method: 'PUT',
		path: '/specs/{spec}/data/{collection}/{doc}',
		tag: 'Artifact data',
		summary: 'Create or replace a document kept by an HTML artifact',
		description: 'data is any JSON value, up to 100 KB; an artifact holds at most 2000 documents.',
		input: doc.extend({ data: z.json() }),
		mcp: { hidden: true },
		run: (app, { spec, collection, doc, data }) => app.artifacts.set(spec, collection, doc, data)
	}),
	defineOperation({
		name: 'delete_artifact_doc',
		method: 'DELETE',
		path: '/specs/{spec}/data/{collection}/{doc}',
		tag: 'Artifact data',
		summary: 'Delete a document kept by an HTML artifact',
		input: doc,
		mcp: { hidden: true },
		run: async (app, { spec, collection, doc }) => {
			await app.artifacts.delete(spec, collection, doc);
			return { deleted: true };
		}
	})
];
