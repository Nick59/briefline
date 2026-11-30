import { createHash } from 'node:crypto';
import { one, run, type Db } from '../../db/connection.ts';

/** Hash of a ticket description as the remote returns it; line endings and edge whitespace do not count. */
export function hashDescription(text: string | null | undefined): string {
	const normalized = (text ?? '').replace(/\r\n?/g, '\n').trim();
	return createHash('sha256').update(normalized).digest('hex');
}

/** Remembers the remote description per linked task, so a pull can tell a remote edit from a stale copy. */
export class DescriptionHashes {
	constructor(private readonly db: Db) {}

	async get(taskId: string, connectionId: string, ticketKey: string): Promise<string | undefined> {
		const row = await one<{ hash: string }>(
			this.db,
			'SELECT hash FROM ticket_description_hashes WHERE task_id = :taskId AND connection_id = :connectionId AND ticket_key = :ticketKey',
			{ taskId, connectionId, ticketKey }
		);
		return row?.hash;
	}

	async set(taskId: string, connectionId: string, ticketKey: string, hash: string): Promise<void> {
		await run(
			this.db,
			`INSERT INTO ticket_description_hashes (task_id, connection_id, ticket_key, hash)
			 VALUES (:taskId, :connectionId, :ticketKey, :hash)
			 ON CONFLICT (task_id, connection_id, ticket_key) DO UPDATE SET hash = excluded.hash`,
			{ taskId, connectionId, ticketKey, hash }
		);
	}

	async clear(taskId: string, connectionId: string, ticketKey: string): Promise<void> {
		await run(
			this.db,
			'DELETE FROM ticket_description_hashes WHERE task_id = :taskId AND connection_id = :connectionId AND ticket_key = :ticketKey',
			{ taskId, connectionId, ticketKey }
		);
	}
}
