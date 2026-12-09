import { DomainError, InvalidInputError } from '../../core/errors.ts';
import type { ProviderSetting } from '#lib/shared/domain/types.ts';
import { SecretError } from '../../crypto/secrets.ts';
import { TicketProviderError, type TicketProvider } from './provider.ts';
import type { TicketProviderRegistry } from './registry.ts';

/** Surfaces failures from an external system as a 502 with the provider's message. */
export function asProviderFailure(error: unknown): DomainError {
	if (error instanceof DomainError) return error;
	const message = error instanceof Error ? error.message : String(error);
	const known = error instanceof TicketProviderError || error instanceof SecretError;
	return new DomainError(
		known ? message : `Request to the ticketing system failed: ${message}`,
		502,
		'provider_error'
	);
}

export function validateFields(
	provider: TicketProvider,
	scope: ProviderSetting['scope'],
	values: Record<string, string>
): Record<string, string> {
	const fields = provider.settings.filter((s) => s.scope === scope);
	const result: Record<string, string> = {};
	for (const [name, raw] of Object.entries(values)) {
		if (!fields.some((f) => f.name === name)) {
			const allowed = fields.map((f) => f.name).join(', ') || 'none';
			throw new InvalidInputError(
				`Unknown ${scope}-level field '${name}' for ${provider.label}. Allowed: ${allowed}`
			);
		}
		const value = raw.trim();
		if (value) result[name] = value;
	}
	for (const field of fields) {
		if (field.required && !result[field.name])
			throw new InvalidInputError(`${field.label} is required`);
	}
	return result;
}

export function requireProvider(registry: TicketProviderRegistry, id: string): TicketProvider {
	const provider = registry.get(id);
	if (!provider) throw new InvalidInputError(`Unknown ticket provider '${id}'`);
	return provider;
}
