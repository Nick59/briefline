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
	data: unknown;
	updated_at: string;
}

const COLUMNS = 'collection, doc_id, data, updated_at';

const toDoc = (row: DocRow): ArtifactDoc => ({
	collection: row.collection,
	id: row.doc_id,
	data: row.data,
	updatedAt: row.updated_at
});

export class ArtifactDocRepository {
	constructor(private readonly db: Db) {}

	async find(specId: string, collection: string, id: string): Promise<ArtifactDoc | undefined> {
		const row = await one<DocRow>(
			this.db,
			`SELECT ${COLUMNS} FROM artifact_docs WHERE spec_id = :specId AND collection = :collection AND doc_id = :id`,
			{ specId, collection, id }
		);
		return row && toDoc(row);
	}

	async list(specId: string, collection: string, limit: number): Promise<ArtifactDoc[]> {
		const rows = await all<DocRow>(
			this.db,
			`SELECT ${COLUMNS} FROM artifact_docs WHERE spec_id = :specId AND collection = :collection ORDER BY doc_id LIMIT :limit`,
			{ specId, collection, limit }
		);
		return rows.map(toDoc);
	}

	async count(specId: string): Promise<number> {
		const row = await one<{ n: number }>(
			this.db,
			'SELECT COUNT(*) AS n FROM artifact_docs WHERE spec_id = :specId',
			{ specId }
		);
		return row?.n ?? 0;
	}

	/** `json` is the document already serialized. */
	async upsert(
		specId: string,
		collection: string,
		id: string,
		json: string,
		updatedAt: string
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO artifact_docs (spec_id, collection, doc_id, data, updated_at)
			 VALUES (:specId, :collection, :id, :json::jsonb, :updatedAt)
			 ON CONFLICT (spec_id, collection, doc_id)
			 DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
			{ specId, collection, id, json, updatedAt }
		);
	}

	async delete(specId: string, collection: string, id: string): Promise<boolean> {
		const { changes } = await run(
			this.db,
			'DELETE FROM artifact_docs WHERE spec_id = :specId AND collection = :collection AND doc_id = :id',
			{ specId, collection, id }
		);
		return changes > 0;
	}
}
