import { INTERNAL_LABEL, isHumanActor, TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import { taskCommentSchema } from '#lib/shared/domain/schemas.ts';
import type { Task, TaskComment } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import { ForbiddenError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import {
	requireEpic,
	requireTask,
	planningLookup,
	type PlanningLookup
} from '../planning/lookup.ts';
import { currentViewer, systemSource, viewerUserId } from '../../core/viewer.ts';

type CommentEvent = 'task.commented' | 'task.comment_updated' | 'task.comment_deleted';

const MAX_STORED = 500;

export class CommentService {
	readonly #lookup: PlanningLookup;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories
	) {
		this.#lookup = planningLookup(repos);
	}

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
		const task = await requireTask(this.#lookup, taskIdOrKey);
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
		await this.repos.comments.insert(comment);
		await this.#emit('task.commented', task, comment, actor);
		return comment;
	}

	async update(id: string, input: { body: string }, actor: string): Promise<TaskComment> {
		const { body } = taskCommentSchema.parse(input);
		const { task, comment } = await this.#own(id, actor, 'edit');
		const updated: TaskComment = { ...comment, body, updatedAt: now() };
		await this.repos.comments.updateBody(id, body, updated.updatedAt);
		await this.#emit('task.comment_updated', task, updated, actor);
		return updated;
	}

	async delete(id: string, actor: string) {
		const { task, comment } = await this.#own(id, actor, 'delete');
		await this.repos.comments.delete(id);
		await this.#emit('task.comment_deleted', task, comment, actor);
	}

	#isHuman(actor: string) {
		return isHumanActor(actor);
	}

	#who(comment: TaskComment) {
		return comment.agent ?? comment.author?.name ?? comment.authorNickname ?? INTERNAL_LABEL;
	}

	/** Rights follow user ids: only the comment's own user may change it, a person their person comments and an agent its agent comments. */
	async #own(
		id: string,
		actor: string,
		verb: string
	): Promise<{ task: Task; comment: TaskComment }> {
		const comment = await this.repos.comments.find(id);
		if (!comment) throw new NotFoundError('Comment', id);
		const kind = this.#isHuman(actor) ? 'human' : 'agent';
		if (!(comment.author?.userId === viewerUserId() && comment.authorKind === kind))
			throw new ForbiddenError(
				!this.#isHuman(actor) && comment.authorKind === 'human'
					? `Only the person can ${verb} a person's comment`
					: `Only ${this.#who(comment)} can ${verb} this comment`
			);
		return { task: await requireTask(this.#lookup, comment.taskId), comment };
	}

	async #emit(type: CommentEvent, task: Task, comment: TaskComment, actor: string | null) {
		const epic = await requireEpic(this.#lookup, task.epicId);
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
