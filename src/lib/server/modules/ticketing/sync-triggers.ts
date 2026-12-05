import { TICKET_SYNC_SOURCE } from '#lib/shared/domain/actors.ts';
import type { Epic, ExternalRef, Project, SyncJob, Task } from '#lib/shared/domain/types.ts';
import type { DomainEvent } from '../../core/events.ts';
import { newId, now } from '../../core/ids.ts';
import type { SyncContext } from './sync-context.ts';
import type { TicketUpdate } from './provider.ts';
import { epicUpdate, eventComment, taskUpdate } from './sync-render.ts';

export const SYNC_TRIGGERS = new Set<DomainEvent['type']>([
	'task.commented',
	'task.comment_updated',
	'task.comment_deleted',
	'task.stage_changed',
	'task.cancelled',
	'task.restored',
	'task.created',
	'task.updated',
	'task.deleted',
	'epic.created',
	'epic.updated'
]);

export async function onEvent(ctx: SyncContext, event: DomainEvent) {
	if (!SYNC_TRIGGERS.has(event.type) || !event.epicId || event.source === TICKET_SYNC_SOURCE)
		return;
	const project = await ctx.planning.findProject(event.projectId);
	if (!project?.ticketing.connectionId || !project.ticketing.autoSync) return;
	const epic = await ctx.planning.findEpic(event.epicId);
	if (!epic) return;
	if (event.type === 'epic.created') {
		for (const task of await ctx.planning.listTasksByEpic(epic.id)) {
			if (task.externalRef)
				await enqueueDescription(
					ctx,
					{
						...event,
						type: 'task.created',
						taskId: task.id,
						data: { key: task.key, title: task.title }
					},
					project,
					epic
				);
		}
	}
	if (event.type === 'epic.updated' && !event.data.fields?.includes('externalRef')) return;

	const descriptionSync =
		event.type === 'task.created' ||
		(event.type === 'task.updated' &&
			(event.data.fields?.includes('description') || event.data.fields?.includes('externalRef')));
	if (event.type === 'task.updated' && !descriptionSync) return;

	if (descriptionSync) {
		await enqueueDescription(ctx, event, project, epic);
		if (event.type !== 'task.created') return;
	}
	if (
		event.type === 'task.commented' ||
		event.type === 'task.comment_updated' ||
		event.type === 'task.comment_deleted'
	) {
		await enqueueComment(ctx, event, project, epic);
		return;
	}

	const comment = eventComment(event);
	if (epic.externalRef?.provider === project.ticketing.provider) {
		void ctx.background(
			await enqueue(ctx, epic, null, epic.externalRef, await epicUpdate(ctx, epic, comment))
		);
	}
	if (
		(event.type === 'task.stage_changed' ||
			event.type === 'task.cancelled' ||
			event.type === 'task.restored') &&
		event.taskId
	) {
		const task = await ctx.planning.findTask(event.taskId);
		if (task?.externalRef?.provider === project.ticketing.provider) {
			void ctx.background(
				await enqueue(
					ctx,
					epic,
					task,
					task.externalRef,
					await taskUpdate(ctx, project, epic, task, comment)
				)
			);
		}
	}
}

export async function enqueueComment(
	ctx: SyncContext,
	event: DomainEvent,
	project: Project,
	epic: Epic
) {
	if (!event.taskId) return;
	const task = await ctx.planning.findTask(event.taskId);
	if (!task?.externalRef || task.externalRef.provider !== project.ticketing.provider) return;
	await enqueueSync(ctx, project, epic, task, 'sync_comment', {
		commentId: 'commentId' in event.data ? event.data.commentId : ''
	});
}

export async function enqueueDescription(
	ctx: SyncContext,
	event: DomainEvent,
	project: Project,
	epic: Epic
) {
	if (!event.taskId) return;
	const task = await ctx.planning.findTask(event.taskId);
	if (!task?.externalRef || task.externalRef.provider !== project.ticketing.provider) return;
	if (
		!task.description.trim() &&
		(event.type === 'task.created' ||
			(event.type === 'task.updated' && !event.data.fields?.includes('description')))
	)
		return;
	// Linking adopts the ticket's description when it has one; a later edit pushes.
	const linking =
		event.type === 'task.created' ||
		(event.type === 'task.updated' && !event.data.fields?.includes('description'));
	await enqueueSync(
		ctx,
		project,
		epic,
		task,
		linking ? 'pull_description' : 'push_description',
		{}
	);
}

export async function enqueueSync(
	ctx: SyncContext,
	project: Project,
	epic: Epic,
	task: Task,
	operation: 'sync_comment' | 'push_description' | 'pull_description',
	payload: Record<string, unknown>
) {
	const timestamp = now();
	const job: SyncJob = {
		id: newId(),
		projectId: project.id,
		epicId: epic.id,
		taskId: task.id,
		provider: task.externalRef!.provider,
		operation,
		payload: {
			ref: task.externalRef,
			...payload,
			connectionId: project.ticketing.connectionId
		},
		status: 'pending',
		attempts: 0,
		lastError: null,
		message: null,
		createdAt: timestamp,
		updatedAt: timestamp
	};
	await ctx.repos.syncJobs.insert(job);
	void ctx.background(job);
}

export async function enqueue(
	ctx: SyncContext,
	epic: Epic,
	task: Task | null,
	ref: ExternalRef,
	update: TicketUpdate
): Promise<SyncJob> {
	const timestamp = now();
	const job: SyncJob = {
		id: newId(),
		projectId: epic.projectId,
		epicId: epic.id,
		taskId: task?.id ?? null,
		provider: ref.provider,
		operation: 'push_update',
		payload: { ref, update },
		status: 'pending',
		attempts: 0,
		lastError: null,
		message: null,
		createdAt: timestamp,
		updatedAt: timestamp
	};
	await ctx.repos.syncJobs.insert(job);
	return job;
}
