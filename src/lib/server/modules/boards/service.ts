import {
	boardStampSchema,
	savedStampSchema,
	boardViewSchema,
	boardItemPatchSchema,
	boardNoteSchema,
	boardPositionSchema,
	type BoardStampInput,
	type SavedStampInput,
	type BoardView,
	type BoardItemPatch,
	type BoardNoteInput,
	type BoardPosition
} from '#lib/shared/domain/schemas.ts';
import { nextSlot } from '#lib/shared/domain/board-layout.ts';
import type { StampColor, StampSize } from '#lib/shared/domain/constants.ts';
import type { Board, BoardItem } from '#lib/shared/domain/types.ts';
import { ConflictError, InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { currentViewer } from '../../core/viewer.ts';
import { requireTask, type PlanningLookup } from '../planning/lookup.ts';
import type { BoardsRepositories } from './repositories.ts';
import type { BoardOwner } from './repository.ts';

export const PERSONAL = 'personal';
const CASCADE_OFFSET = 40;

export class BoardService {
	constructor(
		private readonly repos: Pick<BoardsRepositories, 'items' | 'stamps' | 'views'>,
		private readonly planning: PlanningLookup
	) {}

	async get(board = PERSONAL, version?: number): Promise<Board> {
		const owner = this.#owner(board);
		const current = await this.repos.items.currentVersion(owner);
		const shown = version ?? current;
		if (shown > current) throw new NotFoundError('Board version', String(shown));
		const [versions, items] = await Promise.all([
			this.repos.items.versions(owner),
			this.repos.items.list(owner, shown)
		]);
		return { board, version: shown, current, versions, items };
	}

	/** Starts an empty version; the old items stay readable under their own version. */
	async clean(board = PERSONAL): Promise<Board> {
		const owner = this.#owner(board);
		const current = await this.repos.items.currentVersion(owner);
		await this.repos.items.addVersion(owner, newId(), current + 1, now());
		return this.get(board);
	}

	/** Pinning a task that is already on the board returns the existing item. */
	async pinTask(
		taskRef: string,
		board = PERSONAL,
		position: BoardPosition = {}
	): Promise<BoardItem> {
		const at = boardPositionSchema.parse(position);
		const owner = this.#owner(board);
		const task = await requireTask(this.planning, taskRef);
		if ('teamId' in owner) {
			const epic = await this.planning.findEpic(task.epicId);
			const project = epic && (await this.planning.findProject(epic.projectId));
			if (project?.teamId !== owner.teamId)
				throw new InvalidInputError('The task does not belong to this team');
		}
		const version = await this.repos.items.currentVersion(owner);
		const existing = await this.repos.items.findPinned(owner, version, task.id);
		if (existing) return existing;
		const id = await this.#insert({ owner, kind: 'task', taskId: task.id }, at);
		// A concurrent pin of the same task wins the unique index; return its item.
		return (
			(await this.repos.items.get(id)) ??
			(await this.repos.items.findPinned(owner, version, task.id))!
		);
	}

	async addNote(input: BoardNoteInput, board = PERSONAL): Promise<BoardItem> {
		const { text, ...at } = boardNoteSchema.parse(input);
		const id = await this.#insert({ owner: this.#owner(board), kind: 'text', text }, at);
		return (await this.#item(id))!;
	}

	async addStamp(input: BoardStampInput, board = PERSONAL): Promise<BoardItem> {
		const { label, color, size, ...at } = boardStampSchema.parse(input);
		const id = await this.#insert(
			{ owner: this.#owner(board), kind: 'stamp', text: label, color, size },
			at
		);
		return (await this.#item(id))!;
	}

	async stamps(): Promise<SavedStampInput[]> {
		return this.repos.stamps.list(currentViewer().userId);
	}

	async saveStamp(input: SavedStampInput): Promise<void> {
		const { label, color } = savedStampSchema.parse(input);
		await this.repos.stamps.insert(newId(), currentViewer().userId, label, color, now());
	}

	async forgetStamp(input: SavedStampInput): Promise<void> {
		const { label, color } = savedStampSchema.parse(input);
		await this.repos.stamps.delete(currentViewer().userId, label, color);
	}

	/** The remembered view of each board of the viewer, by board key. */
	async views(): Promise<Record<string, BoardView>> {
		return this.repos.views.list(currentViewer().userId);
	}

	async saveView(input: BoardView, board = PERSONAL): Promise<void> {
		const view = boardViewSchema.parse(input);
		const owner = this.#owner(board);
		const teamId = 'teamId' in owner ? owner.teamId : null;
		await this.repos.views.upsert(newId(), currentViewer().userId, teamId, view, now());
	}

	async update(id: string, input: BoardItemPatch): Promise<BoardItem> {
		const patch = boardItemPatchSchema.parse(input);
		const item = await this.#editable(id);
		if (patch.text !== undefined && item.kind === 'task')
			throw new InvalidInputError('A pinned task has no text');
		if (patch.color !== undefined && item.kind !== 'stamp')
			throw new InvalidInputError('Only a stamp has a color');
		if (patch.size !== undefined && item.kind !== 'stamp')
			throw new InvalidInputError('Only a stamp has a size');
		if ((patch.width !== undefined || patch.height !== undefined) && item.kind === 'stamp')
			throw new InvalidInputError('A stamp cannot be resized');
		await this.repos.items.update(id, patch, now());
		return (await this.#item(id))!;
	}

	async remove(id: string): Promise<void> {
		await this.#editable(id);
		await this.repos.items.delete(id);
	}

	#owner(board: string): BoardOwner {
		const viewer = currentViewer();
		if (board === PERSONAL) return { userId: viewer.userId };
		// A team the viewer is not in is indistinguishable from one that does not exist.
		if (!viewer.teamIds.includes(board)) throw new NotFoundError('Board', board);
		return { teamId: board };
	}

	async #own(id: string) {
		const item = await this.repos.items.ownerOf(id);
		const { owner } = item ?? {};
		const mine =
			owner &&
			('userId' in owner ? owner.userId === currentViewer().userId : this.#isMember(owner.teamId));
		if (!item || !mine) throw new NotFoundError('Board item', id);
		return item;
	}

	async #editable(id: string) {
		const item = await this.#own(id);
		if (item.version !== (await this.repos.items.currentVersion(item.owner)))
			throw new ConflictError('Older board versions are read-only');
		return item;
	}

	#isMember(teamId: string) {
		return currentViewer().teamIds.includes(teamId);
	}

	async #item(id: string) {
		const item = await this.repos.items.get(id);
		if (!item) throw new NotFoundError('Board item', id);
		return item;
	}

	async #insert(
		item: {
			owner: BoardOwner;
			kind: BoardItem['kind'];
			taskId?: string;
			text?: string;
			color?: StampColor;
			size?: StampSize;
		},
		at: BoardPosition
	): Promise<string> {
		const version = await this.repos.items.currentVersion(item.owner);
		const items = await this.repos.items.list(item.owner, version);
		const last = items.at(-1);
		const slot =
			item.kind === 'stamp'
				? { x: last ? last.x + CASCADE_OFFSET : 0, y: last ? last.y + CASCADE_OFFSET : 0 }
				: nextSlot(items, item.kind);
		const id = newId();
		await this.repos.items.insert({ id, version, ...item }, at.x ?? slot.x, at.y ?? slot.y, now());
		return id;
	}
}
