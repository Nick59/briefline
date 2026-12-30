import { STAGE_LABELS, STATUS_LABELS } from '#lib/shared/domain/constants.ts';
import {
	computeProgress,
	taskCurrentStage,
	taskOverallStatus
} from '#lib/shared/domain/progress.ts';
import { mappingKeyForEpic, mappingKeyForTask } from '#lib/shared/domain/status-mapping.ts';
import type { Epic, Project, Task } from '#lib/shared/domain/types.ts';
import type { DomainEvent } from '../../core/events.ts';
import { requireProject } from '../planning/lookup.ts';
import type { SyncContext } from './sync-context.ts';
import type { TicketUpdate } from './provider.ts';

export function eventComment(event: DomainEvent): string | null {
	const footer = `_Updated by ${event.actor} from the AI project dashboard._`;
	if (event.type === 'task.cancelled') {
		const { key, title, reason } = event.data;
		return [`**${key}** ${title}: cancelled`, reason, footer].filter(Boolean).join('\n\n');
	}
	if (event.type === 'task.restored') {
		const { key, title } = event.data;
		return [`**${key}** ${title}: restored`, footer].join('\n\n');
	}
	if (event.type !== 'task.stage_changed') return null;
	const { key, title, stage, to, note } = event.data;
	const line = `**${key}** ${title}: ${STAGE_LABELS[stage]} → ${STATUS_LABELS[to]}`;
	return [line, note, footer].filter(Boolean).join('\n\n');
}

export async function epicUpdate(
	ctx: SyncContext,
	epic: Epic,
	comment: string | null
): Promise<TicketUpdate> {
	const progress = computeProgress(await ctx.planning.listTasksByEpic(epic.id));
	const summary = `Progress ${progress.percent}%${progress.currentStage ? ` · current stage: ${STAGE_LABELS[progress.currentStage]}` : ''}`;
	return {
		status: progress.status,
		stage: progress.currentStage,
		mappingKey: mappingKeyForEpic(progress),
		progress: progress.percent,
		title: epic.title,
		comment: comment && `${comment}\n\n${summary}`,
		dashboardUrl: await dashboardUrl(ctx, epic)
	};
}

export async function taskUpdate(
	ctx: SyncContext,
	project: Project,
	epic: Epic,
	task: Task,
	comment: string | null
): Promise<TicketUpdate> {
	const done = Object.values(task.stages).filter((s) => s === 'done').length;
	return {
		status: taskOverallStatus(task.stages),
		stage: taskCurrentStage(task.stages),
		mappingKey: mappingKeyForTask(task.stages),
		progress: Math.round((done / 3) * 100),
		title: task.title,
		comment,
		dashboardUrl: (await dashboardUrl(ctx, epic, task)) ?? (project.key && null)
	};
}

export async function dashboardUrl(
	ctx: SyncContext,
	epic: Epic,
	task?: Task
): Promise<string | null> {
	if (!ctx.options.publicUrl) return null;
	const project = await requireProject(ctx.planning, epic.projectId);
	const base = `${ctx.options.publicUrl.replace(/\/+$/, '')}/projects/${project.teamSlug}/${project.key}/epics/${epic.key}`;
	return task ? `${base}/tasks/${task.key}` : base;
}
