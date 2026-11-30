import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';
import { inTeams } from '../../core/viewer.ts';

export interface StoredConnection {
	id: string;
	teamId: string;
	name: string;
	provider: string;
	settings: Record<string, string>;
	secretCiphertext: string | null;
	/** Encrypted JSON list of custom headers. */
	headersCiphertext: string | null;
	createdAt: string;
	updatedAt: string;
}

interface ConnectionRow {
	id: string;
	team_id: string;
	name: string;
	provider: string;
	settings: string;
	secret_ciphertext: string | null;
	headers_ciphertext: string | null;
	created_at: string;
	updated_at: string;
}

const toConnection = (row: ConnectionRow): StoredConnection => ({
	id: row.id,
	teamId: row.team_id,
	name: row.name,
	provider: row.provider,
	settings: fromJson<Record<string, string>>(row.settings, {}),
	secretCiphertext: row.secret_ciphertext,
	headersCiphertext: row.headers_ciphertext,
	createdAt: row.created_at,
	updatedAt: row.updated_at
});

export class ConnectionRepository {
	constructor(private readonly db: Db) {}

	async list(): Promise<StoredConnection[]> {
		return (
			await all<ConnectionRow>(
				this.db,
				`SELECT * FROM ticketing_connections WHERE ${inTeams('team_id')} ORDER BY lower(name), id`
			)
		).map(toConnection);
	}

	async find(id: string, lock: boolean | 'share' = false): Promise<StoredConnection | undefined> {
		const row = await one<ConnectionRow>(
			this.db,
			`SELECT * FROM ticketing_connections WHERE id = :id AND ${inTeams('team_id')}${lock === 'share' ? ' FOR SHARE' : lock ? ' FOR UPDATE' : ''}`,
			{
				id
			}
		);
		return row && toConnection(row);
	}

	async insert(connection: StoredConnection): Promise<void> {
		await run(
			this.db,
			`INSERT INTO ticketing_connections (id, team_id, name, provider, settings, secret_ciphertext, headers_ciphertext, created_at, updated_at)
			 VALUES (:id, :teamId, :name, :provider, :settings, :secret, :headers, :createdAt, :updatedAt)`,
			{ ...this.#params(connection), teamId: connection.teamId, createdAt: connection.createdAt }
		);
	}

	async update(connection: StoredConnection): Promise<void> {
		await run(
			this.db,
			`UPDATE ticketing_connections SET name = :name, provider = :provider, settings = :settings,
			 secret_ciphertext = :secret, headers_ciphertext = :headers, updated_at = :updatedAt WHERE id = :id`,
			this.#params(connection)
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM ticketing_connections WHERE id = :id', { id });
	}

	/** Projects that select each connection, keyed by connection id. */
	async usage(): Promise<Map<string, { key: string; name: string }[]>> {
		const rows = await all<{ connection_id: string; key: string; name: string }>(
			this.db,
			`SELECT ticketing_connection_id AS connection_id, key, name FROM projects
			 WHERE ticketing_connection_id IS NOT NULL AND ${inTeams('team_id')} ORDER BY name`
		);
		const usage = new Map<string, { key: string; name: string }[]>();
		for (const { connection_id, key, name } of rows) {
			usage.set(connection_id, [...(usage.get(connection_id) ?? []), { key, name }]);
		}
		return usage;
	}

	#params(connection: StoredConnection) {
		return {
			id: connection.id,
			name: connection.name,
			provider: connection.provider,
			settings: toJson(connection.settings) ?? '{}',
			secret: connection.secretCiphertext,
			headers: connection.headersCiphertext,
			updatedAt: connection.updatedAt
		};
	}
}
