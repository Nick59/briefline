import { mappingKeyFor } from '#lib/shared/domain/status-mapping.ts';
import type { ExternalRef, Project, SyncJob, Task } from '#lib/shared/domain/types.ts';
import { InvalidInputError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import type { ResolvedConnection } from './connections.ts';
import { hashDescription } from './description-hash.ts';
import type { TicketContext, TicketUpdate } from './provider.ts';
import type { SyncContext } from './sync-context.ts';

export function connectionChanged(
	ctx: SyncContext,
	job: SyncJob,
	project: Project,
	result: SyncJob
) {
	const { connectionId } = job.payload as { connectionId: string };
	if (connectionId === project.ticketing.connectionId && project.ticketing.autoSync) return false;
	result.status = 'skipped';
	result.lastError = 'Sync is disabled or the connection changed';
	return true;
}

export async function pushDescription(
	ctx: SyncContext,
	job: SyncJob,
	project: Project,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	result: SyncJob
) {
	if (connectionChanged(ctx, job, project, result)) return;
	const task = job.taskId ? await ctx.planning.findTask(job.taskId) : undefined;
	if (!task || task.externalRef?.provider !== ref.provider || task.externalRef.key !== ref.key) {
		result.status = 'skipped';
		result.lastError = 'Task no longer exists or its linked ticket changed';
		return;
	}
	await writeDescription(ctx, resolved, ref, task, result);
}

export async function writeDescription(
	ctx: SyncContext,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	task: Task,
	result: SyncJob
) {
	const { provider, context } = resolved;
	if (!provider.pushDescription) {
		result.status = 'skipped';
		result.lastError = 'Provider does not sync descriptions';
		return;
	}
	const ticket = { ...context, ref, mapped: null };
	// Read the current description at execution time so a retry never restores an older text.
	const outcome = await provider.pushDescription(ticket, task.description.trim());
	await rememberRemoteDescription(ctx, resolved, ticket, task.id);
	result.status = 'succeeded';
	result.lastError = null;
	result.message = outcome?.note ?? null;
}

/** On linking, the ticket's description wins when it has one; otherwise the Briefline one is pushed. */
export async function pullDescription(
	ctx: SyncContext,
	job: SyncJob,
	project: Project,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	result: SyncJob
) {
	if (connectionChanged(ctx, job, project, result)) return;
	const task = job.taskId ? await ctx.planning.findTask(job.taskId) : undefined;
	if (!task || task.externalRef?.provider !== ref.provider || task.externalRef.key !== ref.key) {
		result.status = 'skipped';
		result.lastError = 'Task no longer exists or its linked ticket changed';
		return;
	}
	const { provider, context } = resolved;
	if (!provider.fetchTicket) {
		result.status = 'skipped';
		result.lastError = 'Provider cannot read tickets';
		return;
	}
	const remote = await provider.fetchTicket({ ...context, ref, mapped: null });
	const text = remote.description?.trim();
	if (!text) {
		if (task.description.trim()) await writeDescription(ctx, resolved, ref, task, result);
		else {
			result.status = 'succeeded';
			result.lastError = null;
		}
		return;
	}
	await ctx.repos.descriptionHashes.set(
		task.id,
		resolved.connection.id,
		ref.key,
		hashDescription(text)
	);
	if (text !== task.description) await ctx.tasks.update(task.id, { description: text }, null);
	result.status = 'succeeded';
	result.lastError = null;
	result.message = 'Description imported from the ticket';
}

/** Records what the ticket returns for the description just written, which is not the markdown itself. */
export async function rememberRemoteDescription(
	ctx: SyncContext,
	resolved: ResolvedConnection,
	ticket: TicketContext,
	taskId: string
) {
	const { provider } = resolved;
	if (!provider.fetchTicket) return;
	const connectionId = resolved.connection.id;
	try {
		const remote = await provider.fetchTicket(ticket);
		await ctx.repos.descriptionHashes.set(
			taskId,
			connectionId,
			ticket.ref.key,
			hashDescription(remote.description)
		);
	} catch {
		// Without a recorded hash the next pull stores the remote text instead of importing it.
		await ctx.repos.descriptionHashes.clear(taskId, connectionId, ticket.ref.key);
	}
}

export async function syncComment(
	ctx: SyncContext,
	job: SyncJob,
	project: Project,
	resolved: ResolvedConnection,
	ref: ExternalRef,
	result: SyncJob
) {
	if (connectionChanged(ctx, job, project, result)) return;
	const { commentId, connectionId } = job.payload as { commentId: string; connectionId: string };
	const { provider, context } = resolved;
	if (!provider.syncComment) throw new InvalidInputError('Provider does not support comment sync');
	const mappedRemoteId = await ctx.repos.ticketComments.findRemoteId(
		commentId,
		connectionId,
		ref.key
	);
	// Read the current comment at execution time: queued edits and retries must never
	// recreate deleted comments or replace a newer body with an old event snapshot.
	const comment = await ctx.planning.findComment(commentId);
	if (comment || mappedRemoteId !== undefined) {
		const remoteId = await provider.syncComment(
			{ ...context, ref, mapped: null },
			{
				id: commentId,
				remoteId: mappedRemoteId ?? null,
				body: comment
					? `${comment.body}\n\n_Comment by ${comment.agent ?? comment.author?.name ?? comment.authorNickname ?? 'Briefline'} from Briefline._`
					: null
			}
		);
		if (comment && !remoteId) throw new InvalidInputError('Provider did not return a comment ID');
		if (remoteId) {
			await ctx.repos.ticketComments.upsert(commentId, connectionId, ref.key, remoteId);
		} else {
			await ctx.repos.ticketComments.delete(commentId, connectionId, ref.key);
		}
	}
	result.status = 'succeeded';
	result.lastError = null;
}

export async function processJob(ctx: SyncContext, job: SyncJob): Promise<SyncJob> {
	const { events } = ctx.deps;
	const { repos } = ctx;
	job = (await repos.syncJobs.find(job.id)) ?? job;
	if (job.status === 'succeeded') return job;
	const { ref, update } = job.payload as { ref: ExternalRef; update: TicketUpdate };
	const provider = ctx.registry.get(job.provider);
	const project = await ctx.planning.findProject(job.projectId);
	const result: SyncJob = { ...job, attempts: job.attempts + 1, message: null, updatedAt: now() };

	if (!provider || !project) {
		result.status = 'skipped';
		result.lastError = provider
			? 'Project no longer exists'
			: `Unknown ticket provider '${job.provider}'`;
	} else {
		try {
			const resolved = await ctx.connections.forProject(project);
			if (!resolved || resolved.provider.id !== provider.id) {
				result.status = 'skipped';
				result.lastError = 'Project has no ticketing connection for this provider';
			} else {
				// Jobs queued before descriptions had their own operation carry this flag.
				const legacyDescription = (job.payload as { description?: boolean }).description;
				if (job.operation === 'sync_comment' && !legacyDescription) {
					await syncComment(ctx, job, project, resolved, ref, result);
				} else if (job.operation === 'pull_description') {
					await pullDescription(ctx, job, project, resolved, ref, result);
				} else if (job.operation === 'push_description' || legacyDescription) {
					await pushDescription(ctx, job, project, resolved, ref, result);
				} else {
					const key = update.mappingKey ?? mappingKeyFor(update.status, update.stage);
					const outcome = await provider.push(
						{
							...resolved.context,
							ref,
							mapped: project.ticketing.statusMapping[key] ?? null
						},
						update
					);
					result.status = 'succeeded';
					result.lastError = null;
					result.message = outcome?.note ?? null;
				}
			}
		} catch (error) {
			result.status = 'failed';
			result.lastError = error instanceof Error ? error.message : String(error);
		}
	}
	await repos.syncJobs.update(result);

	if (project && result.status !== 'skipped') {
		await events.emit({
			type: result.status === 'succeeded' ? 'ticket.synced' : 'ticket.sync_failed',
			projectId: project.id,
			epicId: job.epicId,
			taskId: job.taskId,
			actor: null,
			data: { provider: job.provider, key: ref.key, error: result.lastError ?? undefined }
		});
	}
	return result;
}
