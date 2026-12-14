import { one, run, type Db } from '../../db/connection.ts';

/** Maps Briefline comments to the comments they were pushed to or pulled from, per connection and ticket. */
export class TicketCommentRepository {
	constructor(private readonly db: Db) {}

	async findRemoteId(
		commentId: string,
		connectionId: string,
		ticketKey: string
	): Promise<string | undefined> {
		const row = await one<{ remote_id: string }>(
			this.db,
			'SELECT remote_id FROM ticket_comments WHERE comment_id = :commentId AND connection_id = :connectionId AND ticket_key = :key',
			{ commentId, connectionId, key: ticketKey }
		);
		return row?.remote_id;
	}

	async hasRemote(connectionId: string, ticketKey: string, remoteId: string): Promise<boolean> {
		return Boolean(
			await one(
				this.db,
				'SELECT 1 FROM ticket_comments WHERE connection_id = :connectionId AND ticket_key = :key AND remote_id = :remoteId',
				{ connectionId, key: ticketKey, remoteId }
			)
		);
	}

	async upsert(
		commentId: string,
		connectionId: string,
		ticketKey: string,
		remoteId: string
	): Promise<void> {
		await run(
			this.db,
			`INSERT INTO ticket_comments (comment_id, connection_id, ticket_key, remote_id)
			 VALUES (:commentId, :connectionId, :key, :remoteId)
			 ON CONFLICT (comment_id, connection_id, ticket_key) DO UPDATE SET remote_id = excluded.remote_id`,
			{ commentId, connectionId, key: ticketKey, remoteId }
		);
	}

	async insert(
		commentId: string,
		connectionId: string,
		ticketKey: string,
		remoteId: string
	): Promise<void> {
		await run(
			this.db,
			'INSERT INTO ticket_comments (comment_id, connection_id, ticket_key, remote_id) VALUES (:commentId, :connectionId, :key, :remoteId)',
			{ commentId, connectionId, key: ticketKey, remoteId }
		);
	}

	async delete(commentId: string, connectionId: string, ticketKey: string): Promise<void> {
		await run(
			this.db,
			'DELETE FROM ticket_comments WHERE comment_id = :commentId AND connection_id = :connectionId AND ticket_key = :key',
			{ commentId, connectionId, key: ticketKey }
		);
	}
}
