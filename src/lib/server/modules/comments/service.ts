import { INTERNAL_LABEL, isHumanActor, TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import { taskCommentSchema } from '#lib/shared/domain/schemas.ts';
import type { Task, TaskComment } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { ForbiddenError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireEpic, requireTask } from '../../core/lookup.ts';
import { currentViewer, systemSource, viewerUserId } from '../../core/viewer.ts';

type CommentEvent = 'task.commented' | 'task.comment_updated' | 'task.comment_deleted';

const MAX_STORED = 500;

export class CommentService {
	constructor(private readonly deps: ServiceDeps) {}

	/**
	 * A null actor is internal work, which must run under `asSystem` with a source. Only the ticket sync
	 * may pass `external`, the name the tracker gives the author of content it imports.
	 */
	async add(
		taskIdOrKey: string,
		input: { body: string },
		actor: string | null,
		external?: { nickname: string | null }
	): Promise<TaskComment> {
		const { body } = taskCommentSchema.parse(input);
		const task = await requireTask(this.deps.repos, taskIdOrKey);
		const source = actor === null ? systemSource() : undefined;
		if (actor === null && !source)
			throw new ForbiddenError('Only internal jobs write without an actor');
		if (external && source !== TICKET_SYNC_SOURCE)
			throw new ForbiddenError('Only the ticket sync imports external authors');
		const userId = viewerUserId();
		const timestamp = now();
		const comment: TaskComment = {
			id: newId(),
			taskId: task.id,
			author: userId ? { userId, name: currentViewer().name } : null,
			agent: actor !== null && !this.#isHuman(actor) ? actor : null,
			authorNickname: external?.nickname ?? null,
			source: source ?? null,
			authorKind: external
				? 'external'
				: actor === null
					? 'internal'
					: this.#isHuman(actor)
						? 'human'
						: 'agent',
			body,
			createdAt: timestamp,
			updatedAt: timestamp
		};
		await this.deps.repos.comments.insert(comment);
		await this.#emit('task.commented', task, comment, actor);
		return comment;
	}

	async update(id: string, input: { body: string }, actor: string): Promise<TaskComment> {
		const { body } = taskCommentSchema.parse(input);
		const { task, comment } = await this.#own(id, actor, 'edit');
		const updated: TaskComment = { ...comment, body, updatedAt: now() };
		await this.deps.repos.comments.updateBody(id, body, updated.updatedAt);
		await this.#emit('task.comment_updated', task, updated, actor);
		return updated;
	}

	async delete(id: string, actor: string) {
		const { task, comment } = await this.#own(id, actor, 'delete');
		await this.deps.repos.comments.delete(id);
		await this.#emit('task.comment_deleted', task, comment, actor);
	}

	#isHuman(actor: string) {
		return isHumanActor(actor);
	}

	#who(comment: TaskComment) {
		return comment.agent ?? comment.author?.name ?? comment.authorNickname ?? INTERNAL_LABEL;
	}

	/** The person may change any person's comment; an agent only its owner's agent comments. */
	async #own(
		id: string,
		actor: string,
		verb: string
	): Promise<{ task: Task; comment: TaskComment }> {
		const comment = await this.deps.repos.comments.find(id);
		if (!comment) throw new NotFoundError('Comment', id);
		// Rights follow user ids: a person may change any person's comment, an agent only its owner's agent comments.
		const mine = comment.author?.userId === viewerUserId();
		if (
			this.#isHuman(actor)
				? comment.authorKind !== 'human'
				: !(mine && comment.authorKind === 'agent')
		)
			throw new ForbiddenError(
				this.#isHuman(actor)
					? `Only ${this.#who(comment)} can ${verb} this comment`
					: comment.authorKind === 'human'
						? `Only the person can ${verb} a person's comment`
						: `Only ${this.#who(comment)} can ${verb} this comment`
			);
		return { task: await requireTask(this.deps.repos, comment.taskId), comment };
	}

	async #emit(type: CommentEvent, task: Task, comment: TaskComment, actor: string | null) {
		const epic = await requireEpic(this.deps.repos, task.epicId);
		await this.deps.events.emit({
			type,
			projectId: epic.projectId,
			epicId: epic.id,
			taskId: task.id,
			actor,
			data: {
				key: task.key,
				title: task.title,
				commentId: comment.id,
				body: comment.body.slice(0, MAX_STORED)
			}
		});
	}
}
