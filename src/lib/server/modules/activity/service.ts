import type { Activity, Page } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { newId, now } from '../../core/ids.ts';
import { currentSessionId } from '../../core/request-context.ts';
import { viewerUserId } from '../../core/viewer.ts';
import {
	requireEpic,
	requireProject,
	requireTask,
	type PlanningLookup
} from '../planning/lookup.ts';
import { withTicketKey } from '#lib/shared/lib/ticket-key.ts';
import type { ActivityWho } from '#lib/shared/domain/actors.ts';
import { describeEvent } from './describe.ts';

export interface Paging {
	limit?: number;
	offset?: number;
}

const withTicket = (activity: Activity): Activity => {
	const key = activity.data.key;
	if (!activity.ticket || typeof key !== 'string') return activity;
	return { ...activity, message: withTicketKey(activity.message, key, activity.ticket.key) };
};

const rewrite = (page: Page<Activity>): Page<Activity> => ({
	...page,
	items: page.items.map(withTicket)
});

export interface ActivityQuery extends Paging {
	project?: string;
	epic?: string;
	actor?: string;
	who?: ActivityWho;
}

export class ActivityService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly planning: PlanningLookup
	) {
		deps.events.subscribe(async (event) => {
			// The epic row is already gone when an epic is deleted, so the entry keeps no epic link.
			const epicId = event.type === 'epic.deleted' ? null : event.epicId;
			await deps.repos.activity.insert({
				id: newId(),
				projectId: event.projectId,
				epicId,
				taskId: event.taskId,
				actor: event.actor,
				source: event.source ?? null,
				action: event.type,
				message: describeEvent(event),
				data: event.data as Record<string, unknown>,
				sessionId: currentSessionId(),
				userId: viewerUserId(),
				createdAt: now()
			});
		});
	}

	/** The external ticket key of the task, or of the epic for epic events and epic specs. */
	async externalKeyOf(event: {
		type: string;
		taskId: string | null;
		epicId: string | null;
	}): Promise<string | null> {
		const ref = event.taskId
			? (await this.planning.findTask(event.taskId))?.externalRef
			: (event.type.startsWith('epic.') ||
						event.type.startsWith('spec.') ||
						event.type.startsWith('question.')) &&
				  event.epicId
				? (await this.planning.findEpic(event.epicId))?.externalRef
				: null;
		return ref?.key ?? null;
	}

	async recent(paging?: Paging): Promise<Page<Activity>> {
		return rewrite(await this.deps.repos.activity.list({ ...paging }));
	}

	/** All activity, filtered by project, epic, actor, and people or agents. */
	async list(query: ActivityQuery = {}): Promise<Page<Activity>> {
		const { repos } = this.deps;
		const { project, epic, actor, who = 'all', ...paging } = query;
		return rewrite(
			await repos.activity.list({
				projectId: project ? (await requireProject(this.planning, project)).id : undefined,
				epicId: epic ? (await requireEpic(this.planning, epic)).id : undefined,
				actor,
				who: who === 'all' ? undefined : who,
				...paging
			})
		);
	}

	async actors(): Promise<string[]> {
		return await this.deps.repos.activity.actors();
	}

	async forProject(idOrKey: string, paging?: Paging): Promise<Page<Activity>> {
		return rewrite(
			await this.deps.repos.activity.list({
				projectId: (await requireProject(this.planning, idOrKey)).id,
				...paging
			})
		);
	}

	async forEpic(idOrKey: string, paging?: Paging): Promise<Page<Activity>> {
		return rewrite(
			await this.deps.repos.activity.list({
				epicId: (await requireEpic(this.planning, idOrKey)).id,
				...paging
			})
		);
	}

	async forSession(id: string, paging?: Paging): Promise<Page<Activity>> {
		return rewrite(await this.deps.repos.activity.list({ sessionId: id, ...paging }));
	}

	async forTask(idOrKey: string, paging?: Paging): Promise<Page<Activity>> {
		return rewrite(
			await this.deps.repos.activity.list({
				taskId: (await requireTask(this.planning, idOrKey)).id,
				...paging
			})
		);
	}
}
