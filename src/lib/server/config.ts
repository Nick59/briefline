export interface ServerConfig {
	databaseUrl: string;
	attachmentsDir: string;
	apiToken: string | null;
	anthropicApiKey: string | null;
	anthropicModel: string;
	seedDemo: boolean;
}

export function readConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
	return {
		databaseUrl: env.DATABASE_URL || 'postgres://briefline:briefline@localhost:5432/briefline',
		attachmentsDir: env.BRIEFLINE_ATTACHMENTS_DIR || 'data/attachments',
		apiToken: env.PM_API_TOKEN || null,
		anthropicApiKey: env.ANTHROPIC_API_KEY || null,
		anthropicModel: env.PM_BRIEF_MODEL || 'claude-opus-5-5',
		seedDemo: env.PM_SEED_DEMO !== 'false'
	};
}
