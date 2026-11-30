import type { SmtpConfig } from './modules/users/mailer.ts';

export interface ServerConfig {
	databaseUrl: string;
	attachmentsDir: string;
	apiToken: string | null;
	anthropicApiKey: string | null;
	anthropicModel: string;
	seedDemo: boolean;
	smtp: SmtpConfig | null;
	/** Also receives every mail the console fallback prints, as JSON lines. */
	mailFile: string | null;
}

export function readConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
	return {
		databaseUrl: env.DATABASE_URL || 'postgres://briefline:briefline@localhost:5432/briefline',
		attachmentsDir: env.BRIEFLINE_ATTACHMENTS_DIR || 'data/attachments',
		apiToken: env.PM_API_TOKEN || null,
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
		mailFile: env.BRIEFLINE_MAIL_FILE || null
	};
}
