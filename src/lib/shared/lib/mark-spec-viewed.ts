import { refreshAll } from '$app/navigation';
import { resolve } from '$app/paths';

/** Tells the server that a person opened the spec, then reloads so the Viewed badge appears. */
export async function markSpecViewed(specId: string) {
	try {
		const response = await fetch(resolve('/api/v1/specs/[spec]/viewed', { spec: specId }), {
			method: 'POST'
		});
		if (response.ok) await refreshAll();
	} catch {
		// The badge is a convenience; a failed request must not disturb reading.
	}
}
