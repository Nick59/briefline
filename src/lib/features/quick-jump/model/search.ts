import { requestOperation } from '#lib/shared/lib/api-request.ts';
import type { TicketHit } from './types.ts';

export async function searchTickets(text: string, signal?: AbortSignal): Promise<TicketHit[]> {
	return requestOperation<TicketHit[]>('find_tickets', { query: text, limit: 8 }, signal);
}
