import type { Activity, PageView } from '#lib/shared/domain/types.ts';

export async function fetchActivityPage(
	query: Record<string, string>,
	page: number,
	size: number
): Promise<PageView<Activity>> {
	const params = new URLSearchParams({ ...query, page: String(page), size: String(size) });
	const response = await fetch(`/activity/page?${params}`, {
		headers: { accept: 'application/json' }
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return (await response.json()) as PageView<Activity>;
}
