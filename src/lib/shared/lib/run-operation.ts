import type { OperationName } from '../domain/api-routes.ts';
import { requestOperation } from './api-request.ts';
import { refreshAll } from '$app/navigation';
import { toast } from 'svelte-sonner';

export type OperationResult<T = unknown> = { ok: true; result: T } | { ok: false; message: string };

export async function runOperation<T = unknown>(
	op: OperationName,
	input: Record<string, unknown>,
	options: { success?: string; refresh?: boolean; silent?: boolean } = {}
): Promise<OperationResult<T>> {
	let outcome: OperationResult<T>;
	try {
		outcome = { ok: true, result: await requestOperation<T>(op, input) };
	} catch (error) {
		outcome = { ok: false, message: error instanceof Error ? error.message : 'Network error' };
	}

	if (outcome.ok) {
		if (options.success) toast.success(options.success);
		if (options.refresh !== false) await refreshAll();
	} else if (!options.silent) {
		toast.error(outcome.message);
	}
	return outcome;
}
