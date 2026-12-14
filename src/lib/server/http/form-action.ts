import { fail } from '@sveltejs/kit';
import { ZodError } from 'zod';
import { DomainError } from '../core/errors.ts';

/** Turns a failed account action into a form failure the page can show next to the fields. */
export function formFailure(error: unknown, values: Record<string, unknown> = {}) {
	if (error instanceof ZodError)
		return fail(400, { ...values, error: error.issues[0]?.message ?? 'Check the form' });
	if (error instanceof DomainError)
		return fail(error.status, { ...values, error: error.message, code: error.code });
	throw error;
}

export const clientIp = (event: { getClientAddress(): string }): string => {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
};
