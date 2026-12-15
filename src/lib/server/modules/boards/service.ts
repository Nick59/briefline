import {
	boardItemPatchSchema,
	boardNoteSchema,
	boardPositionSchema,
	type BoardItemPatch,
	type BoardNoteInput,
	type BoardPosition
} from '#lib/shared/domain/schemas.ts';
import type { Board, BoardItem } from '#lib/shared/domain/types.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { currentViewer } from '../../core/viewer.ts';
import { requireTask, type PlanningLookup } from '../planning/lookup.ts';
import type { BoardsRepositories } from './repositories.ts';
import type { BoardOwner } from './repository.ts';

export const PERSONAL = 'personal';
const CASCADE_OFFSET = 40;

export class BoardService {
	constructor(
		private readonly repos: Pick<BoardsRepositories, 'items'>,
		private readonly planning: PlanningLookup
	) {}

	async get(board = PERSONAL): Promise<Board> {
		return { board, items: await this.repos.items.list(this.#owner(board)) };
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
		const existing = await this.repos.items.findPinned(owner, task.id);
		if (existing) return existing;
		const id = await this.#insert({ owner, kind: 'task', taskId: task.id }, at);
		// A concurrent pin of the same task wins the unique index; return its item.
		return (await this.repos.items.get(id)) ?? (await this.repos.items.findPinned(owner, task.id))!;
	}

	async addNote(input: BoardNoteInput, board = PERSONAL): Promise<BoardItem> {
		const { text, ...at } = boardNoteSchema.parse(input);
		const id = await this.#insert({ owner: this.#owner(board), kind: 'text', text }, at);
		return (await this.#item(id))!;
	}

	async update(id: string, input: BoardItemPatch): Promise<BoardItem> {
		const patch = boardItemPatchSchema.parse(input);
		const item = await this.#own(id);
		if (patch.text !== undefined && item.kind !== 'text')
			throw new InvalidInputError('Only a note has text');
		await this.repos.items.update(id, patch, now());
		return (await this.#item(id))!;
	}

	async remove(id: string): Promise<void> {
		await this.#own(id);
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

	#isMember(teamId: string) {
		return currentViewer().teamIds.includes(teamId);
	}

	async #item(id: string) {
		const item = await this.repos.items.get(id);
		if (!item) throw new NotFoundError('Board item', id);
		return item;
	}

	async #insert(
		item: { owner: BoardOwner; kind: 'task' | 'text'; taskId?: string; text?: string },
		at: BoardPosition
	): Promise<string> {
		const last = (await this.repos.items.list(item.owner)).at(-1);
		const id = newId();
		await this.repos.items.insert(
			{ id, ...item },
			at.x ?? (last ? last.x + CASCADE_OFFSET : 0),
			at.y ?? (last ? last.y + CASCADE_OFFSET : 0),
			now()
		);
		return id;
	}
}
