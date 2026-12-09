import { z } from 'zod';
import { text } from './common.ts';

const settingsRecord = z
	.record(z.string(), text(500))
	.describe('Provider fields as name/value strings; see list_ticket_providers for the names');

export const mappedStateSchema = z.object({
	id: text(200).min(1).describe('State id in the external system'),
	name: text(200).describe('State name, kept for display')
});

export const statusMappingSchema = z
	.object({
		not_started: mappedStateSchema,
		dev: mappedStateSchema,
		test: mappedStateSchema,
		deploy: mappedStateSchema,
		done: mappedStateSchema
	})
	.partial()
	.describe('External state per Briefline status. Omitted keys use the provider default.');

const headersInput = z
	.array(
		z.object({
			name: text(200).min(1).describe('Header name, e.g. CF-Access-Client-Id'),
			value: text(4096)
				.optional()
				.describe(
					'Header value. Omit or leave empty to keep the stored value of an existing header.'
				)
		})
	)
	.max(20)
	.describe(
		'Custom HTTP headers sent with every request to the provider, stored encrypted. The full list: headers left out are removed. Values are never returned.'
	);

const connectionFields = {
	name: text(120).min(1),
	settings: settingsRecord,
	secret: text(2000).describe(
		'API key or token. Write-only: it is stored encrypted, never returned.'
	),
	headers: headersInput
};

export const createTicketingConnectionSchema = z.object({
	teamId: text(100)
		.optional()
		.describe("Team that owns the connection; defaults to the caller's personal team"),
	name: connectionFields.name,
	provider: text(40).min(1).describe('Provider id from list_ticket_providers'),
	settings: connectionFields.settings.default({}),
	secret: connectionFields.secret.optional(),
	headers: connectionFields.headers.optional()
});

export const updateTicketingConnectionSchema = z
	.object({
		...connectionFields,
		clearSecret: z.literal(true).describe('Removes the stored secret')
	})
	.partial();

export const configureTeamTicketingSchema = z.object({
	connectionId: z.string().min(1).describe('Id of a connection of this team'),
	target: settingsRecord.default({}).describe('Target-level provider fields'),
	statusMapping: statusMappingSchema.default({}),
	autoSync: z.boolean().default(true),
	autoPull: z.boolean().default(false),
	pullMinutes: z.union([z.literal(5), z.literal(10)]).default(10)
});

export type CreateTicketingConnectionInput = z.input<typeof createTicketingConnectionSchema>;
export type UpdateTicketingConnectionInput = z.input<typeof updateTicketingConnectionSchema>;
export type ConfigureTeamTicketingInput = z.input<typeof configureTeamTicketingSchema>;
