import type { InboxItem } from '#lib/shared/domain/types.ts';
import { isHumanActor } from '#lib/shared/domain/actors.ts';
import { transaction } from '../../db/connection.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import { requireProject, type PlanningLookup } from '../planning/lookup.ts';
import { currentViewer } from '../../core/viewer.ts';
import { MAX_ACTIVITY_LIST_SIZE } from '../activity/constants.ts';
import type { AgentsRepositories } from '../agents/repositories.ts';
import type { InboxTarget } from './repository.ts';

const TASK_ACTIONS = new Set([
	'task.created',
	'task.updated',
	'task.cancelled',
	'task.restored',
	'task.blocked',
	'task.unblocked',
	'task.commented',
	'task.comment_updated',
	'task.comment_deleted',
	'task.stage_changed'
]);

export class InboxService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: Pick<AgentsRepositories, 'activity' | 'inbox'>,
		private readonly planning: PlanningLookup
	) {
		// Must be created after ActivityService: its before-commit step has to number the entries first.
		deps.events.subscribe(async (event) => {
			const target: InboxTarget | null =
				event.taskId && TASK_ACTIONS.has(event.type)
					? { taskId: event.taskId }
					: event.epicId && event.type.startsWith('question.') && event.type !== 'question.deleted'
						? { epicId: event.epicId }
						: null;
			if (!target) return;
			const flaggedAt = now();
			deps.db.beforeCommit(async () => {
				const { first, last } = repos.activity.pendingRange();
				await repos.inbox.flag(target, first, last, flaggedAt);
			});
		});
	}

	/** Whoever calls as a person sees that person's inbox, read per user; an agent sees its own. Keys carry the user id, so two users running one agent name keep separate acknowledgements. */
	#viewer(actor: string) {
		const { userId } = currentViewer();
		return isHumanActor(actor)
			? { ack: `person:${userId}`, agent: null }
			: { ack: `agent:${userId}:${actor}`, agent: actor };
	}

	/** Items with changes by others since the viewer's acknowledgement, oldest first. */
	async list(viewer: string, project?: string): Promise<InboxItem[]> {
		const { repos } = this;
		const { ack, agent } = this.#viewer(viewer);
		const rows = await repos.inbox.list(
			ack,
			agent,
			project ? (await requireProject(this.planning, project)).id : undefined
		);
		const items: InboxItem[] = [];
		for (const row of rows) {
			const task = row.taskId ? await this.planning.findTask(row.taskId) : undefined;
			const epic = await this.planning.findEpic(row.epicId ?? task?.epicId ?? '');
			const owner = epic && (await this.planning.findProject(epic.projectId));
			if (!epic || !owner) continue;
			const page = await repos.activity.list({
				...(task ? { taskId: task.id } : { epicId: epic.id, actionPrefix: 'question.' }),
				sinceSeq: row.ackedSeq === null ? row.sinceSeq : row.ackedSeq + 1,
				excludeSelf: agent === null ? {} : { agent },
				limit: MAX_ACTIVITY_LIST_SIZE
			});
			items.push({
				kind: task ? 'task' : 'epic',
				id: task?.id ?? epic.id,
				key: task?.key ?? epic.key,
				title: task?.title ?? epic.title,
				epicKey: epic.key,
				projectKey: owner.key,
				teamSlug: owner.teamSlug,
				flaggedAt: row.flaggedAt,
				seq: row.lastSeq,
				...(task && { assignee: task.assignee }),
				ackedBy: (await repos.inbox.acks(row.id)).map((ack) => ({
					agent: ack.agent.replace(/^agent:[^:]*:/, ''),
					ackedAt: ack.ackedAt,
					upToDate: ack.ackedSeq >= row.lastSeq
				})),
				changes: page.items.reverse()
			});
		}
		return items;
	}

	async count(viewer: string, project?: string): Promise<number> {
		const { repos } = this;
		const { ack, agent } = this.#viewer(viewer);
		return await repos.inbox.count(
			ack,
			agent,
			project ? (await requireProject(this.planning, project)).id : undefined
		);
	}

	/** Acknowledges for the person, up to each item's latest change. */
	async markSeen(items: string[]): Promise<{ acknowledged: string[] }> {
		return await this.#ack(`person:${currentViewer().userId}`, items);
	}

	/**
	 * Acknowledges task or epic keys for one agent, up to the given sequence number or the item's
	 * latest change. An unknown key fails before anything is acknowledged.
	 */
	async ack(
		agent: string,
		items: (string | { item: string; seq: number })[]
	): Promise<{ acknowledged: string[] }> {
		if (isHumanActor(agent))
			throw new InvalidInputError('People mark inbox items seen in the dashboard');
		return await this.#ack(this.#viewer(agent).ack, items);
	}

	async #ack(
		agent: string,
		items: (string | { item: string; seq: number })[]
	): Promise<{ acknowledged: string[] }> {
		const { repos } = this;
		const targets: { key: string; target: InboxTarget; seq: number | undefined }[] = [];
		for (const entry of items) {
			const { item, seq } = typeof entry === 'string' ? { item: entry, seq: undefined } : entry;
			targets.push({ ...(await this.#resolve(item)), seq });
		}
		const at = now();
		return {
			acknowledged: await transaction(this.deps.db, async () => {
				const acknowledged: string[] = [];
				for (const { key, target, seq } of targets) {
					const row = await repos.inbox.find(target);
					if (
						row &&
						(await repos.inbox.ack(row.id, agent, Math.min(seq ?? row.lastSeq, row.lastSeq), at))
					)
						acknowledged.push(key);
				}
				return acknowledged;
			})
		};
	}

	async #resolve(item: string): Promise<{ key: string; target: InboxTarget }> {
		const task = await this.planning.findTask(item);
		if (task) return { key: task.key, target: { taskId: task.id } };
		const epic = await this.planning.findEpic(item);
		if (!epic) throw new NotFoundError('Task or epic', item);
		return { key: epic.key, target: { epicId: epic.id } };
	}
}
