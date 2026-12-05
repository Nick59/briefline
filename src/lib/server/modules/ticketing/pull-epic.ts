import {
	mappingKeyForTask,
	mappingKeyFromState,
	stagesFor
} from '#lib/shared/domain/status-mapping.ts';
import type { Epic, ExternalRef, Project, Task } from '#lib/shared/domain/types.ts';
import type { CommentService } from '../comments/service.ts';
import type { EpicService } from '../epics/service.ts';
import type { TaskService } from '../tasks/service.ts';
import type { ResolvedConnection } from './connections.ts';
import { hashDescription } from './description-hash.ts';
import type { RemoteTicket } from './provider.ts';
import type { TicketingRepositories } from './repositories.ts';

const OWN_FOOTERS = ['from Briefline._', 'from the AI project dashboard._'];
const DESCRIPTION_HEADER = '**Briefline task description';

export interface PullServices {
	tasks: TaskService;
	epics: EpicService;
	comments: CommentService;
}

export interface PullImportContext {
	repos: Pick<TicketingRepositories, 'ticketComments' | 'descriptionHashes'>;
	services: PullServices;
}

async function fetchRemote(resolved: ResolvedConnection, ref: ExternalRef): Promise<RemoteTicket> {
	return await resolved.provider.fetchTicket!({ ...resolved.context, ref, mapped: null });
}

export async function pullEpic(
	ctx: PullImportContext,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	epic: Epic
): Promise<number> {
	const remote = await fetchRemote(resolved, ref);
	const input: { title?: string; summary?: string } = {};
	const title = remote.title.trim();
	if (title && title !== epic.title) input.title = title;
	const description = remote.description?.trim();
	if (description && description !== epic.summary) input.summary = description;
	if (!Object.keys(input).length) return 0;
	await ctx.services.epics.update(epic.id, input, null);
	return 1;
}

export async function pullTask(
	ctx: PullImportContext,
	project: Project,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	task: Task
): Promise<number> {
	const remote = await fetchRemote(resolved, ref);
	const input: {
		title?: string;
		description?: string;
		stages?: Task['stages'];
	} = {};
	const title = remote.title.trim();
	if (title && title !== task.title) input.title = title;
	const description = await remoteDescriptionEdit(ctx, resolved, ref, task, remote);
	if (description && description !== task.description) input.description = description;
	if (remote.state && !task.cancelledAt && !task.blockedAt) {
		const current = mappingKeyForTask(task.stages);
		const key = mappingKeyFromState(remote.state, project.ticketing.statusMapping, current);
		if (key && key !== current) input.stages = stagesFor(key);
	}
	let changed = 0;
	if (Object.keys(input).length) {
		await ctx.services.tasks.update(task.id, input, null);
		changed = 1;
	}
	return changed + (await importComments(ctx, resolved, ref, task, remote));
}

/**
 * The ticket's description, only when it changed there since Briefline last wrote or read it.
 * Otherwise the ticket holds a stale copy (Plane returns plain text, not our markdown) and the
 * Briefline text stays.
 */
async function remoteDescriptionEdit(
	ctx: PullImportContext,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	task: Task,
	remote: RemoteTicket
): Promise<string | undefined> {
	const connectionId = resolved.connection.id;
	const hash = hashDescription(remote.description);
	const known = await ctx.repos.descriptionHashes.get(task.id, connectionId, ref.key);
	if (known === hash) return undefined;
	await ctx.repos.descriptionHashes.set(task.id, connectionId, ref.key, hash);
	// A first sight of the ticket only fills an empty Briefline description.
	if (known === undefined && task.description.trim()) return undefined;
	return remote.description?.trim() || undefined;
}

async function importComments(
	ctx: PullImportContext,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	task: Task,
	remote: RemoteTicket
): Promise<number> {
	let imported = 0;
	const connectionId = resolved.connection.id;
	const sorted = [...remote.comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
	for (const comment of sorted) {
		const known = await ctx.repos.ticketComments.hasRemote(connectionId, ref.key, comment.id);
		if (known) continue;
		if (OWN_FOOTERS.some((footer) => comment.body.includes(footer))) continue;
		if (comment.body.startsWith(DESCRIPTION_HEADER)) continue;
		const added = await ctx.services.comments.add(task.id, { body: comment.body }, null, {
			nickname: comment.author
		});
		await ctx.repos.ticketComments.insert(added.id, connectionId, ref.key, comment.id);
		imported++;
	}
	return imported;
}
