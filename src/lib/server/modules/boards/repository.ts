import type { StampColor, StampSize } from '#lib/shared/domain/constants.ts';
import type { BoardItem, StageStatuses } from '#lib/shared/domain/types.ts';
import { all, one, run, type Db } from '../../db/connection.ts';
import { inTeams } from '../../core/viewer.ts';

export type BoardOwner = { userId: string } | { teamId: string };

export interface ItemRow {
	id: string;
	owner: BoardOwner;
	kind: BoardItem['kind'];
	taskId: string | null;
	version: number;
}

interface Row {
	id: string;
	user_id: string | null;
	team_id: string | null;
	kind: BoardItem['kind'];
	task_id: string | null;
	version: number;
	text: string | null;
	color: StampColor | null;
	size: StampSize | null;
	x: number;
	y: number;
	width: number | null;
	height: number | null;
	task_key: string | null;
	task_title: string | null;
	project_key: string | null;
	team_slug: string | null;
	epic_key: string | null;
	dev_status: StageStatuses['dev'] | null;
	test_status: StageStatuses['test'] | null;
	deploy_status: StageStatuses['deploy'] | null;
}

const ownerColumn = (owner: BoardOwner) => ('userId' in owner ? 'user_id' : 'team_id');
const ownerId = (owner: BoardOwner) => ('userId' in owner ? owner.userId : owner.teamId);

// Pinned tasks of a team the viewer has left are hidden rather than shown to them.
const SELECT = `SELECT b.id, b.user_id, b.team_id, b.kind, b.task_id, b.version, b.text, b.color, b.size, b.x, b.y, b.width, b.height,
	t.key AS task_key, t.title AS task_title, p.key AS project_key, team.slug AS team_slug, e.key AS epic_key,
	t.dev_status, t.test_status, t.deploy_status
	FROM board_items b
	LEFT JOIN tasks t ON t.id = b.task_id
	LEFT JOIN epics e ON e.id = t.epic_id
	LEFT JOIN projects p ON p.id = e.project_id
	LEFT JOIN teams team ON team.id = p.team_id`;
const VISIBLE = `(b.kind <> 'task' OR ${inTeams('p.team_id')})`;

const toItem = (row: Row): BoardItem => ({
	id: row.id,
	kind: row.kind,
	x: row.x,
	y: row.y,
	width: row.width,
	height: row.height,
	text: row.text,
	color: row.color,
	size: row.size,
	task: row.task_id
		? {
				key: row.task_key!,
				title: row.task_title!,
				projectKey: row.project_key!,
				teamSlug: row.team_slug!,
				epicKey: row.epic_key!,
				stages: { dev: row.dev_status!, test: row.test_status!, deploy: row.deploy_status! }
			}
		: null
});

export class BoardRepository {
	constructor(private readonly db: Db) {}

	async list(owner: BoardOwner, version: number): Promise<BoardItem[]> {
		const rows = await all<Row>(
			this.db,
			`${SELECT} WHERE b.${ownerColumn(owner)} = :owner AND b.version = :version AND ${VISIBLE}
			 ORDER BY b.created_at, b.id`,
			{ owner: ownerId(owner), version }
		);
		return rows.map(toItem);
	}

	async findPinned(
		owner: BoardOwner,
		version: number,
		taskId: string
	): Promise<BoardItem | undefined> {
		const row = await one<Row>(
			this.db,
			`${SELECT} WHERE b.${ownerColumn(owner)} = :owner AND b.version = :version AND b.task_id = :taskId
			 AND ${VISIBLE}`,
			{ owner: ownerId(owner), version, taskId }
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
				taskId: row.task_id,
				version: row.version
			}
		);
	}

	/** Returns false when the task is already pinned to this board. */
	async insert(
		item: {
			id: string;
			owner: BoardOwner;
			kind: BoardItem['kind'];
			version: number;
			taskId?: string;
			text?: string;
			color?: StampColor;
			size?: StampSize;
		},
		x: number,
		y: number,
		at: string
	): Promise<boolean> {
		const { changes } = await run(
			this.db,
			`INSERT INTO board_items (id, ${ownerColumn(item.owner)}, kind, version, task_id, text, color, size, x, y, created_at, updated_at)
			 VALUES (:id, :owner, :kind, :version, :taskId, :text, :color, :size, :x, :y, :at, :at)
			 ON CONFLICT DO NOTHING`,
			{
				id: item.id,
				owner: ownerId(item.owner),
				kind: item.kind,
				version: item.version,
				taskId: item.taskId ?? null,
				text: item.text ?? null,
				color: item.color ?? null,
				size: item.size ?? null,
				x,
				y,
				at
			}
		);
		return changes > 0;
	}

	async update(
		id: string,
		patch: {
			x?: number;
			y?: number;
			text?: string;
			color?: StampColor;
			size?: StampSize;
			width?: number;
			height?: number;
		},
		at: string
	): Promise<void> {
		await run(
			this.db,
			`UPDATE board_items SET x = COALESCE(:x, x), y = COALESCE(:y, y),
			 text = COALESCE(:text, text), color = COALESCE(:color, color), size = COALESCE(:size, size),
			 width = COALESCE(:width, width), height = COALESCE(:height, height), updated_at = :at WHERE id = :id`,
			{
				id,
				x: patch.x ?? null,
				y: patch.y ?? null,
				text: patch.text ?? null,
				color: patch.color ?? null,
				size: patch.size ?? null,
				width: patch.width ?? null,
				height: patch.height ?? null,
				at
			}
		);
	}

	async delete(id: string): Promise<void> {
		await run(this.db, 'DELETE FROM board_items WHERE id = :id', { id });
	}

	/** The highest version of the board; version 1 has no row. */
	async currentVersion(owner: BoardOwner): Promise<number> {
		const row = await one<{ current: number | null }>(
			this.db,
			`SELECT MAX(number) AS current FROM board_versions WHERE ${ownerColumn(owner)} = :owner`,
			{ owner: ownerId(owner) }
		);
		return row?.current ?? 1;
	}

	async versions(owner: BoardOwner): Promise<{ number: number; createdAt: string | null }[]> {
		const rows = await all<{ number: number; created_at: string }>(
			this.db,
			`SELECT number, created_at FROM board_versions WHERE ${ownerColumn(owner)} = :owner ORDER BY number`,
			{ owner: ownerId(owner) }
		);
		return [
			{ number: 1, createdAt: null },
			...rows.map((r) => ({ number: r.number, createdAt: r.created_at }))
		];
	}

	/** A concurrent clean of the same version loses the unique index and changes nothing. */
	async addVersion(owner: BoardOwner, id: string, number: number, at: string): Promise<void> {
		await run(
			this.db,
			`INSERT INTO board_versions (id, ${ownerColumn(owner)}, number, created_at)
			 VALUES (:id, :owner, :number, :at) ON CONFLICT DO NOTHING`,
			{ id, owner: ownerId(owner), number, at }
		);
	}
}
