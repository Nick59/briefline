import type { OidcSettings } from './modules/users/oidc.ts';
import { isLoopback } from './modules/oauth/redirect-uri.ts';
import type { SmtpConfig } from './modules/users/mailer.ts';
import { SECRET_KEY_ENV } from './crypto/secrets.ts';

export interface ServerConfig {
	databaseUrl: string;
	attachmentsDir: string;
	/** Issuer of OAuth tokens and origin of mailed links; null in development, where the request origin stands in. */
	publicUrl: string | null;
	anthropicApiKey: string | null;
	anthropicModel: string;
	seedDemo: boolean;
	smtp: SmtpConfig | null;
	oidc: OidcSettings | null;
	turnstile: { siteKey: string; secret: string } | null;
	/** Also receives every mail the console fallback prints, as JSON lines. */
	mailFile: string | null;
}

export function readConfig(
	env: Record<string, string | undefined> = process.env,
	production = process.env.NODE_ENV === 'production'
): ServerConfig {
	// The Host header is client-controlled, so a production server must not build issuer or mail links from it.
	if (production && !env.PM_PUBLIC_URL) throw new Error('PM_PUBLIC_URL must be set in production');
	if (production && !(env.SMTP_HOST && env.SMTP_FROM))
		throw new Error('SMTP_HOST and SMTP_FROM must be set in production');
	// The password login step seals its cookie with this key, so every login fails without it.
	if (production && !env[SECRET_KEY_ENV])
		throw new Error(`${SECRET_KEY_ENV} must be set in production`);
	const issuer = env.OIDC_ISSUER;
	// A plain-http issuer would let the network read or alter the login exchange.
	if (production && issuer?.startsWith('http:') && !isLoopback(issuer))
		throw new Error('OIDC_ISSUER must use https in production');
	return {
		databaseUrl: env.DATABASE_URL || 'postgres://briefline:briefline@localhost:5432/briefline',
		attachmentsDir: env.BRIEFLINE_ATTACHMENTS_DIR || 'data/attachments',
		publicUrl: env.PM_PUBLIC_URL?.replace(/\/+$/, '') || null,
		anthropicApiKey: env.ANTHROPIC_API_KEY || null,
		anthropicModel: env.PM_BRIEF_MODEL || 'claude-opus-5-5',
		seedDemo: env.PM_SEED_DEMO !== 'false',
		smtp:
			env.SMTP_HOST && env.SMTP_FROM
				? {
						host: env.SMTP_HOST,
						port: Number(env.SMTP_PORT) || 587,
						user: env.SMTP_USER || null,
						pass: env.SMTP_PASS || null,
						from: env.SMTP_FROM
					}
				: null,
		oidc:
			env.OIDC_ISSUER && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET
				? {
						issuer: env.OIDC_ISSUER,
						clientId: env.OIDC_CLIENT_ID,
						clientSecret: env.OIDC_CLIENT_SECRET,
						name: env.OIDC_NAME || null
					}
				: null,
		turnstile:
			env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET
				? { siteKey: env.TURNSTILE_SITE_KEY, secret: env.TURNSTILE_SECRET }
				: null,
		mailFile: env.BRIEFLINE_MAIL_FILE || null
	};
}
