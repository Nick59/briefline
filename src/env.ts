import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value;

const names = [
	'BRIEFLINE_SECRET_KEY',
	'DATABASE_URL',
	'BRIEFLINE_ATTACHMENTS_DIR',
	'PM_PUBLIC_URL',
	'PM_SEED_DEMO',
	'PM_BRIEF_MODEL',
	'ANTHROPIC_API_KEY',
	'SMTP_HOST',
	'SMTP_PORT',
	'SMTP_USER',
	'SMTP_PASS',
	'SMTP_FROM',
	'OIDC_ISSUER',
	'OIDC_CLIENT_ID',
	'OIDC_CLIENT_SECRET',
	'OIDC_NAME',
	'TURNSTILE_SITE_KEY',
	'TURNSTILE_SECRET',
	'BRIEFLINE_MAIL_FILE',
	'BRIEFLINE_DEBUG_TICKETING',
	'BRIEFLINE_ALLOW_PRIVATE_FETCH',
	'BRIEFLINE_REQUEST_LIMIT'
] as const;

export const variables = defineEnvVars(
	Object.fromEntries(names.map((name) => [name, { schema: optional }])) as Record<
		(typeof names)[number],
		{ schema: typeof optional }
	>
);
