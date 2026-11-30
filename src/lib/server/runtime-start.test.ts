import { afterAll, describe, expect, it, vi } from 'vitest';
import { openDatabase, run } from './db/connection.ts';
import { runAs } from './core/viewer.ts';
import { PresenceRepository } from './modules/presence/repository.ts';
import { testAttachmentsDir } from './testing/app.ts';

const url = process.env.TEST_DATABASE_URL;

// Vitest throws on an export the factory does not name, so every variable the config reads is listed.
vi.mock('$app/env/private', () => ({
	DATABASE_URL: process.env.TEST_DATABASE_URL,
	BRIEFLINE_ATTACHMENTS_DIR: process.env.TEST_ATTACHMENTS_DIR,
	PM_SEED_DEMO: 'false',
	PM_PUBLIC_URL: undefined,
	ANTHROPIC_API_KEY: undefined,
	PM_BRIEF_MODEL: undefined,
	SMTP_HOST: undefined,
	SMTP_FROM: undefined,
	SMTP_PORT: undefined,
	SMTP_USER: undefined,
	SMTP_PASS: undefined,
	OIDC_ISSUER: undefined,
	OIDC_CLIENT_ID: undefined,
	OIDC_CLIENT_SECRET: undefined,
	OIDC_NAME: undefined,
	BRIEFLINE_MAIL_FILE: undefined,
	BRIEFLINE_SECRET_KEY: undefined
}));

describe.skipIf(!url)('startApp', () => {
	afterAll(async () => {
		const { app } = await import('./runtime.ts');
		app().ticketPull.stop();
		await app().db.close();
	});

	it('restores the presence saved before a restart', async () => {
		if (!/(test|e2e)$/.test(new URL(url!).pathname.slice(1)))
			throw new Error('TEST_DATABASE_URL must name a database ending in test or e2e');
		process.env.TEST_ATTACHMENTS_DIR = testAttachmentsDir();
		const db = openDatabase(url!);
		await run(db, 'DROP SCHEMA IF EXISTS public CASCADE');
		await run(db, 'DROP SCHEMA IF EXISTS drizzle CASCADE');
		await run(db, 'CREATE SCHEMA public');
		await db.migrate();
		await run(db, "INSERT INTO users (id, name, created_at) VALUES ('u1', 'Ada', 't')");
		await new PresenceRepository(db).save('u1', {
			actor: 'repo:agent',
			lastSeenAt: new Date().toISOString(),
			transport: 'mcp'
		});
		await db.close();

		const { startApp } = await import('./runtime.ts');
		const started = await startApp();
		const viewer = { userId: 'u1', name: 'Ada', teamIds: [] };
		expect(runAs(viewer, () => started.presence.list()).map((a) => a.actor)).toEqual([
			'repo:agent'
		]);
	});
});
