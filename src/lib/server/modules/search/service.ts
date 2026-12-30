import type { Epic, Project, Task } from '#lib/shared/domain/types.ts';
import type { PlanningLookup } from '../planning/lookup.ts';

export type TicketKind = 'task' | 'epic' | 'project';

export interface TicketHit {
	kind: TicketKind;
	id: string;
	key: string;
	title: string;
	/** Key of the linked external ticket (Plane, Jira, GitHub ...), when there is one. */
	externalKey: string | null;
	projectKey: string;
	teamSlug: string;
	epicKey: string | null;
	epicTitle: string | null;
	path: string;
	/** True when the query is the entity's own key or its external key, not just a text match. */
	exact: boolean;
}

export const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');

export class TicketSearchService {
	constructor(private readonly planning: PlanningLookup) {}

	async find(rawQuery: string, limit = 8): Promise<TicketHit[]> {
		const query = rawQuery.trim();
		if (!query) return [];

		const hits = new Map<string, TicketHit>();
		const add = (hit: TicketHit) => {
			const id = `${hit.kind}:${hit.id}`;
			if (!hits.has(id)) hits.set(id, hit);
		};

		for (const project of await this.planning.findProjectsByKey(query))
			add(this.#projectHit(project));
		for (const epic of await this.planning.findEpicsByKey(query))
			add(await this.#epicHit(epic, true));
		for (const task of await this.planning.findTasksByKey(query))
			add(await this.#taskHit(task, true));

		const externalKeys = externalCandidates(query);
		for (const e of await this.planning.findEpicsByExternalKey(externalKeys))
			add(await this.#epicHit(e, true));
		for (const t of await this.planning.findTasksByExternalKey(externalKeys))
			add(await this.#taskHit(t, true));

		for (const t of await this.planning.searchTasksByText(escapeLike(query), limit))
			add(await this.#taskHit(t, false));
		return [...hits.values()].slice(0, limit);
	}

	#projectHit(project: Project): TicketHit {
		return {
			kind: 'project',
			id: project.id,
			key: project.key,
			title: project.name,
			externalKey: null,
			projectKey: project.key,
			teamSlug: project.teamSlug,
			epicKey: null,
			epicTitle: null,
			path: `/projects/${project.teamSlug}/${project.key}`,
			exact: true
		};
	}

	async #epicHit(epic: Epic, exact: boolean): Promise<TicketHit> {
		const project = (await this.planning.findProject(epic.projectId))!;
		return {
			kind: 'epic',
			id: epic.id,
			key: epic.key,
			title: epic.title,
			externalKey: epic.externalRef?.key ?? null,
			projectKey: project.key,
			teamSlug: project.teamSlug,
			epicKey: epic.key,
			epicTitle: epic.title,
			path: `/projects/${project.teamSlug}/${project.key}/epics/${epic.key}`,
			exact
		};
	}

	async #taskHit(task: Task, exact: boolean): Promise<TicketHit> {
		const epic = (await this.planning.findEpic(task.epicId))!;
		const project = (await this.planning.findProject(epic.projectId))!;
		return {
			kind: 'task',
			id: task.id,
			key: task.key,
			title: task.title,
			externalKey: task.externalRef?.key ?? null,
			projectKey: project.key,
			teamSlug: project.teamSlug,
			epicKey: epic.key,
			epicTitle: epic.title,
			path: `/projects/${project.teamSlug}/${project.key}/epics/${epic.key}/tasks/${task.key}`,
			exact
		};
	}
}

/** `#123` and `123` both match a stored `#123`, since trackers differ in whether they keep the hash. */
function externalCandidates(query: string): string[] {
	const bare = query.replace(/^#/, '');
	return bare ? [...new Set([query, bare, `#${bare}`])] : [query];
}
