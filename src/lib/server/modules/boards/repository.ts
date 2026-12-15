import type { BoardItem, StageStatuses } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import { inTeams } from '../../core/viewer.ts';

export type BoardOwner = { userId: string } | { teamId: string };

export interface ItemRow {
	id: string;
	owner: BoardOwner;
	kind: 'task' | 'text';
	taskId: string | null;
}

interface Row {
	id: string;
	user_id: string | null;
	team_id: string | null;
	kind: 'task' | 'text';
	task_id: string | null;
	text: string | null;
	x: number;
	y: number;
	task_key: string | null;
	task_title: string | null;
	project_key: string | null;
	epic_key: string | null;
	dev_status: StageStatuses['dev'] | null;
	test_status: StageStatuses['test'] | null;
	deploy_status: StageStatuses['deploy'] | null;
}

const ownerColumn = (owner: BoardOwner) => ('userId' in owner ? 'user_id' : 'team_id');
const ownerId = (owner: BoardOwner) => ('userId' in owner ? owner.userId : owner.teamId);

// Pinned tasks of a team the viewer has left are hidden rather than shown to them.
const SELECT = `SELECT b.id, b.user_id, b.team_id, b.kind, b.task_id, b.text, b.x, b.y,
	t.key AS task_key, t.title AS task_title, p.key AS project_key, e.key AS epic_key,
	t.dev_status, t.test_status, t.deploy_status
	FROM board_items b
	LEFT JOIN tasks t ON t.id = b.task_id
	LEFT JOIN epics e ON e.id = t.epic_id
	LEFT JOIN projects p ON p.id = e.project_id`;
const VISIBLE = `(b.kind = 'text' OR ${inTeams('p.team_id')})`;

const toItem = (row: Row): BoardItem => ({
	id: row.id,
	kind: row.kind,
	x: row.x,
	y: row.y,
	text: row.text,
	task: row.task_id
		? {
				key: row.task_key!,
				title: row.task_title!,
				projectKey: row.project_key!,
				epicKey: row.epic_key!,
				stages: { dev: row.dev_status!, test: row.test_status!, deploy: row.deploy_status! }
			}
		: null
});

export class BoardRepository {
	constructor(private readonly db: Db) {}

	async list(owner: BoardOwner): Promise<BoardItem[]> {
		const rows = await all<Row>(
			this.db,
			`${SELECT} WHERE b.${ownerColumn(owner)} = :owner AND ${VISIBLE} ORDER BY b.created_at, b.id`,
			{ owner: ownerId(owner) }
		);
		return rows.map(toItem);
	}

	async findPinned(owner: BoardOwner, taskId: string): Promise<BoardItem | undefined> {
		const row = await one<Row>(
			this.db,
			`${SELECT} WHERE b.${ownerColumn(owner)} = :owner AND b.task_id = :taskId AND ${VISIBLE}`,
			{ owner: ownerId(owner), taskId }
		);
		return row && toItem(row);
	}

	async get(id: string): Promise<BoardItem | undefined> {
		const row = await one<Row>(this.db, `${SELECT} WHERE b.id = :id AND ${VISIBLE}`, { id });
		return row && toItem(row);
	}

	/** The owner of an item, to decide whether the viewer may change it. */
	async ownerOf(id: string): Promise<ItemRow | undefined> {
		const row = await one<Row>(this.db, `${SELECT} WHERE b.id = :id`, { id });
		return (
			row && {
				id: row.id,
				owner: row.user_id ? { userId: row.user_id } : { teamId: row.team_id! },
				kind: row.kind,
				taskId: row.task_id
			}
		);
	}

	/** Returns false when the task is already pinned to this board. */
	async insert(
		item: { id: string; owner: BoardOwner; kind: 'task' | 'text'; taskId?: string; text?: string },
		x: number,
		y: number,
		at: string
	): Promise<boolean> {
		const { changes } = await run(
			this.db,
			`INSERT INTO board_items (id, ${ownerColumn(item.owner)}, kind, task_id, text, x, y, created_at, updated_at)
			 VALUES (:id, :owner, :kind, :taskId, :text, :x, :y, :at, :at)
			 ON CONFLICT DO NOTHING`,
			{
				id: item.id,
				owner: ownerId(item.owner),
				kind: item.kind,
				taskId: item.taskId ?? null,
				text: item.text ?? null,
				x,
				y,
				at
			}
		);
		return changes > 0;
	}

	async update(
		id: string,
		patch: { x?: number; y?: number; text?: string },
		at: string
	): Promise<void> {
		await run(
			this.db,
			`UPDATE board_items SET x = COALESCE(:x, x), y = COALESCE(:y, y),
			 text = COALESCE(:text, text), updated_at = :at WHERE id = :id`,
			{ id, x: patch.x ?? null, y: patch.y ?? null, text: patch.text ?? null, at }
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM board_items WHERE id = :id', { id });
	}
}
