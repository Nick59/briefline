import type { TicketHit } from './types.ts';

export async function searchTickets(text: string, signal?: AbortSignal): Promise<TicketHit[]> {
	const response = await fetch(`/quick-jump?query=${encodeURIComponent(text)}&limit=8`, {
		signal
	});
	if (!response.ok) throw new Error(String(response.status));
	return (await response.json()) as TicketHit[];
}
