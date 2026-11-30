import { all, one, run, type Db, type Params } from '../../db/connection.ts';
import { epicVisible, taskVisible } from '../../core/viewer.ts';
import { NOT_SELF } from '../activity/repository.ts';

export type InboxTarget = { taskId: string } | { epicId: string };

export type InboxRow = {
	id: number;
	sinceSeq: number;
	lastSeq: number;
	flaggedAt: string;
	/** The viewer's acknowledged sequence number. */
	ackedSeq: number | null;
} & ({ taskId: string; epicId: null } | { taskId: null; epicId: string });

export interface InboxAck {
	agent: string;
	ackedSeq: number;
	ackedAt: string;
}

interface Row {
	id: number;
	task_id: string | null;
	epic_id: string | null;
	since_seq: number;
	last_seq: number;
	flagged_at: string;
	acked_seq: number | null;
}

const column = (target: InboxTarget) => ('taskId' in target ? 'task_id' : 'epic_id');
const idOf = (target: InboxTarget) => ('taskId' in target ? target.taskId : target.epicId);

// A task item belongs to its epic's project, an epic item to its own.
const scope = (projectId?: string) =>
	projectId
		? {
				join: `LEFT JOIN tasks t ON t.id = i.task_id
				       JOIN epics e ON e.id = COALESCE(i.epic_id, t.epic_id)`,
				where: ['e.project_id = :projectId'],
				params: { projectId } as Params
			}
		: { join: '', where: [] as string[], params: {} as Params };

const whereOf = (conditions: string[]) =>
	conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

const VISIBLE = `((i.task_id IS NOT NULL AND ${taskVisible('i.task_id')})
	OR (i.epic_id IS NOT NULL AND ${epicVisible('i.epic_id')}))`;

// Epic items only watch thread events, as the activity list in the service does.
const UNREAD = `EXISTS (
	SELECT 1 FROM activity a
	WHERE a.seq > COALESCE(k.acked_seq, i.since_seq - 1)
	  AND ${NOT_SELF}
	  AND (a.task_id = i.task_id OR (a.epic_id = i.epic_id AND a.action LIKE 'question.%')))`;

export class InboxRepository {
	constructor(private readonly db: Db) {}

	/** A flagged target keeps its first sequence number and moves its last one. */
	async flag(target: InboxTarget, first: number, last: number, flaggedAt: string): Promise<void> {
		await run(
			this.db,
			`INSERT INTO inbox (${column(target)}, since_seq, last_seq, flagged_at)
			 VALUES (:id, :first, :last, :flaggedAt)
			 ON CONFLICT(${column(target)}) DO UPDATE SET last_seq = :last`,
			{ id: idOf(target), first, last, flaggedAt }
		);
	}

	async find(target: InboxTarget): Promise<{ id: number; lastSeq: number } | undefined> {
		const row = await one<{ id: number; last_seq: number }>(
			this.db,
			`SELECT id, last_seq FROM inbox WHERE ${column(target)} = :id`,
			{ id: idOf(target) }
		);
		return row && { id: row.id, lastSeq: row.last_seq };
	}

	/** Moves the agent's acknowledgement forward, never back. Returns whether it advanced. */
	async ack(itemId: number, agent: string, seq: number, at: string): Promise<boolean> {
		const result = await run(
			this.db,
			`INSERT INTO inbox_acks (item_id, agent, acked_seq, acked_at) VALUES (:itemId, :agent, :seq, :at)
			 ON CONFLICT(item_id, agent) DO UPDATE SET acked_seq = excluded.acked_seq, acked_at = excluded.acked_at
			 WHERE excluded.acked_seq > inbox_acks.acked_seq`,
			{ itemId, agent, seq, at }
		);
		return Number(result.changes) > 0;
	}

	async acks(itemId: number): Promise<InboxAck[]> {
		return (
			await all<{ agent: string; acked_seq: number; acked_at: string }>(
				this.db,
				'SELECT agent, acked_seq, acked_at FROM inbox_acks WHERE item_id = :itemId ORDER BY acked_at',
				{ itemId }
			)
		).map((row) => ({ agent: row.agent, ackedSeq: row.acked_seq, ackedAt: row.acked_at }));
	}

	/** Items with activity after the viewer's acknowledgement by anyone but the viewer (as `agent`, or as a person when null), oldest first. */
	async list(viewer: string, agent: string | null, projectId?: string): Promise<InboxRow[]> {
		const { join, where, params } = scope(projectId);
		return (
			await all<Row>(
				this.db,
				`SELECT i.*, k.acked_seq FROM inbox i ${join}
			 LEFT JOIN inbox_acks k ON k.item_id = i.id AND k.agent = :viewer
			 ${whereOf([...where, VISIBLE, UNREAD])} ORDER BY i.since_seq, i.id`,
				{ ...params, viewer, selfAgent: agent }
			)
		).map(
			(row) =>
				({
					id: row.id,
					taskId: row.task_id,
					epicId: row.epic_id,
					sinceSeq: row.since_seq,
					lastSeq: row.last_seq,
					flaggedAt: row.flagged_at,
					ackedSeq: row.acked_seq
				}) as InboxRow
		);
	}

	async count(viewer: string, agent: string | null, projectId?: string): Promise<number> {
		const { join, where, params } = scope(projectId);
		return (await one<{ n: number }>(
			this.db,
			`SELECT COUNT(*) AS n FROM inbox i ${join}
			 LEFT JOIN inbox_acks k ON k.item_id = i.id AND k.agent = :viewer
			 ${whereOf([...where, VISIBLE, UNREAD])}`,
			{ ...params, viewer, selfAgent: agent }
		))!.n;
	}
}
