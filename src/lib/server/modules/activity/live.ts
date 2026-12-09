import type { LiveEvent } from '#lib/shared/domain/live.ts';
import { withTicketKey } from '#lib/shared/lib/ticket-key.ts';
import type { DomainEvent } from '../../core/events.ts';
import { describeEvent } from './describe.ts';

const text = (value: unknown) => (typeof value === 'string' ? value : null);

/** Returns the wire form of an event for the live view, or null when it belongs to another project than `projectId` (null accepts every project). */
export async function toLiveEvent(
	event: DomainEvent,
	projectId: string | null,
	externalKeyOf: (event: DomainEvent) => Promise<string | null>,
	at: Date = new Date()
): Promise<LiveEvent | null> {
	if (projectId !== null && event.projectId !== projectId) return null;
	const data = event.data as Record<string, unknown>;
	const internalKey = text(data.key);
	const externalKey = event.type.startsWith('ticket.') ? null : await externalKeyOf(event);
	return {
		type: event.type,
		transport: event.transport ?? null,
		actor: event.actor,
		source: event.source ?? null,
		taskId: event.taskId,
		epicId: event.epicId,
		key: externalKey && internalKey ? externalKey : internalKey,
		internalKey,
		title: text(data.title),
		data,
		message: withTicketKey(describeEvent(event), internalKey, externalKey),
		at: at.toISOString()
	};
}

export const formatSse = (event: LiveEvent) => `data: ${JSON.stringify(event)}\n\n`;
