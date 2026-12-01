import { deserialize } from '$app/forms';
import { goto, invalidateAll } from '$app/navigation';
import { toast } from 'svelte-sonner';

export type ActionOutcome = { ok: true; data: Record<string, unknown> } | { ok: false };

/**
 * Posts to a form action of the current page (or a full `path?/action` of another) and reports the outcome as a toast. Team
 * management lives in form actions only, so there is no API operation to call instead.
 */
export async function postAction(
	action: string,
	fields: Record<string, string> = {},
	success?: string
): Promise<ActionOutcome> {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	let message = 'Request failed';
	try {
		const response = await fetch(action.includes('?') ? action : `?/${action}`, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		const result = deserialize(await response.text());
		if (result.type === 'redirect') {
			if (success) toast.success(success);
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- the location comes from our own action redirect
			await goto(result.location, { invalidateAll: true });
			return { ok: true, data: {} };
		}
		if (result.type === 'success') {
			if (success) toast.success(success);
			await invalidateAll();
			return { ok: true, data: result.data ?? {} };
		}
		if (result.type === 'failure') message = String(result.data?.error ?? message);
		else if (result.type === 'error') message = result.error?.message ?? message;
	} catch (error) {
		message = error instanceof Error ? error.message : 'Network error';
	}
	toast.error(message);
	return { ok: false };
}
