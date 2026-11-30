import { all, one, run, type Db } from '../../db/connection.ts';

export interface Invite {
	/** The stored hash doubles as the handle to revoke by: it cannot be turned back into a link. */
	id: string;
	teamId: string;
	expiresAt: string;
	maxUses: number | null;
	uses: number;
	createdAt: string;
}

interface InviteRow {
	token_hash: string;
	team_id: string;
	expires_at: string;
	max_uses: number | null;
	uses: number;
	created_at: string;
}

const toInvite = (row: InviteRow): Invite => ({
	id: row.token_hash,
	teamId: row.team_id,
	expiresAt: row.expires_at,
	maxUses: row.max_uses,
	uses: row.uses,
	createdAt: row.created_at
});

/** Invites are found by the hash of their link or by team, never through a viewer: the service checks ownership. */
export class InviteRepository {
	constructor(private readonly db: Db) {}

	async insert(invite: {
		tokenHash: string;
		teamId: string;
		createdBy: string;
		expiresAt: string;
		maxUses: number | null;
		createdAt: string;
	}) {
		await run(
			this.db,
			`INSERT INTO team_invites (token_hash, team_id, created_by, expires_at, max_uses, created_at)
			 VALUES (:tokenHash, :teamId, :createdBy, :expiresAt, :maxUses, :createdAt)`,
			invite
		);
	}

	/** Invites that can still be used. */
	async listActive(teamId: string, at: string): Promise<Invite[]> {
		return (
			await all<InviteRow>(
				this.db,
				`SELECT * FROM team_invites
				 WHERE team_id = :teamId AND revoked_at IS NULL AND expires_at > :at
				   AND (max_uses IS NULL OR uses < max_uses)
				 ORDER BY created_at DESC, token_hash`,
				{ teamId, at }
			)
		).map(toInvite);
	}

	async revoke(teamId: string, id: string, at: string): Promise<boolean> {
		const { changes } = await run(
			this.db,
			`UPDATE team_invites SET revoked_at = :at WHERE token_hash = :id AND team_id = :teamId AND revoked_at IS NULL`,
			{ teamId, id, at }
		);
		return changes > 0;
	}

	/** The team of a link that is still usable. */
	async usableTeam(
		tokenHash: string,
		at: string
	): Promise<{ id: string; name: string } | undefined> {
		return await one<{ id: string; name: string }>(
			this.db,
			`SELECT t.id, t.name FROM team_invites i JOIN teams t ON t.id = i.team_id
			 WHERE i.token_hash = :tokenHash AND i.revoked_at IS NULL AND i.expires_at > :at
			   AND (i.max_uses IS NULL OR i.uses < i.max_uses)`,
			{ tokenHash, at }
		);
	}

	/** Takes one use. The condition and the increment are one statement, so concurrent joins cannot pass the limit. */
	async consume(tokenHash: string, at: string): Promise<boolean> {
		const { changes } = await run(
			this.db,
			`UPDATE team_invites SET uses = uses + 1
			 WHERE token_hash = :tokenHash AND revoked_at IS NULL AND expires_at > :at
			   AND (max_uses IS NULL OR uses < max_uses)`,
			{ tokenHash, at }
		);
		return changes > 0;
	}

	async teamIdOf(tokenHash: string): Promise<string | undefined> {
		return (
			await one<{ team_id: string }>(
				this.db,
				'SELECT team_id FROM team_invites WHERE token_hash = :tokenHash',
				{ tokenHash }
			)
		)?.team_id;
	}
}
