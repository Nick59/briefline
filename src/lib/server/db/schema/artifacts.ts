import { jsonb, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { specs } from './planning.ts';

export const artifactDocs = pgTable(
	'artifact_docs',
	{
		specId: text('spec_id')
			.notNull()
			.references(() => specs.id, { onDelete: 'cascade' }),
		collection: text().notNull(),
		docId: text('doc_id').notNull(),
		data: jsonb().notNull(),
		updatedAt: text('updated_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.specId, t.collection, t.docId] })]
);
