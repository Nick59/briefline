import { all, one, run, type Db } from '../../db/connection.ts';

export interface ArtifactDoc {
	collection: string;
	id: string;
	data: unknown;
	updatedAt: string;
}

interface DocRow {
	collection: string;
	doc_id: string;
	data: string;
	updated_at: string;
}

const toDoc = (row: DocRow): ArtifactDoc => ({
	collection: row.collection,
	id: row.doc_id,
	data: JSON.parse(row.data),
	updatedAt: row.updated_at
});

export class ArtifactDataRepository {
	constructor(private readonly db: Db) {}

	find(specId: string, collection: string, id: string): ArtifactDoc | undefined {
		const row = one<DocRow>(
			this.db,
			'SELECT collection, doc_id, data, updated_at FROM artifact_docs WHERE spec_id = :specId AND collection = :collection AND doc_id = :id',
			{ specId, collection, id }
		);
		return row && toDoc(row);
	}

	list(specId: string, collection: string, limit: number): ArtifactDoc[] {
		return all<DocRow>(
			this.db,
			'SELECT collection, doc_id, data, updated_at FROM artifact_docs WHERE spec_id = :specId AND collection = :collection ORDER BY doc_id LIMIT :limit',
			{ specId, collection, limit }
		).map(toDoc);
	}

	count(specId: string): number {
		return (
			one<{ n: number }>(
				this.db,
				'SELECT COUNT(*) AS n FROM artifact_docs WHERE spec_id = :specId',
				{
					specId
				}
			)?.n ?? 0
		);
	}

	upsert(specId: string, collection: string, id: string, data: string, updatedAt: string) {
		run(
			this.db,
			`INSERT INTO artifact_docs (spec_id, collection, doc_id, data, updated_at)
			VALUES (:specId, :collection, :id, :data, :updatedAt)
			ON CONFLICT (spec_id, collection, doc_id) DO UPDATE SET data = :data, updated_at = :updatedAt`,
			{ specId, collection, id, data, updatedAt }
		);
	}

	delete(specId: string, collection: string, id: string): boolean {
		return (
			run(
				this.db,
				'DELETE FROM artifact_docs WHERE spec_id = :specId AND collection = :collection AND doc_id = :id',
				{ specId, collection, id }
			).changes > 0
		);
	}
}
