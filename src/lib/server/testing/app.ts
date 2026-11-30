import { randomUUID } from 'node:crypto';
import { onTestFinished } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig, type ServerConfig } from '../config.ts';
import { createContainer } from '../container.ts';
import { testDb } from './pglite.ts';

/** A throwaway directory, so a test never sweeps the files of a real data directory. */
export const testAttachmentsDir = () => join(tmpdir(), `briefline-attachments-${randomUUID()}`);

export const testConfig = () => ({ ...readConfig({}), attachmentsDir: testAttachmentsDir() });

export interface FetchCall {
	url: string;
	init: RequestInit;
}

/** A fresh app on an in-memory Postgres. The fake fetch records every outgoing request instead of sending it. */
export async function testApp(
	env: Record<string, string | undefined> = {},
	respond: (call: FetchCall) => Response = () => Response.json({}),
	config: Partial<ServerConfig> = {},
	clock?: () => number
) {
	const calls: FetchCall[] = [];
	const fetchImpl = (async (url: string | URL, init: RequestInit = {}) => {
		const call = { url: String(url), init };
		calls.push(call);
		return respond(call);
	}) as typeof fetch;
	const app = createContainer(await testDb(), {
		config: { ...testConfig(), ...config },
		env,
		fetch: fetchImpl,
		clock
	});
	await app.presence.load();
	// Background pushes must not write into the next test's recycled database.
	onTestFinished(async () => {
		await app.ticketing.idle();
		await app.ticketPull.idle();
	});
	return { app, calls };
}

export type TestApp = Awaited<ReturnType<typeof testApp>>['app'];

/** Creates a connection and selects it for the project. Flat settings are split by field scope. */
export async function connectProject(
	app: TestApp,
	projectKey: string,
	provider: string,
	settings: Record<string, string> = {},
	extra: {
		secret?: string;
		statusMapping?: Record<string, { id: string; name: string }>;
		name?: string;
	} = {}
) {
	const fields = app.ticketing.providers().find((p) => p.id === provider)!.settings;
	const pick = (scope: 'connection' | 'project') =>
		Object.fromEntries(
			Object.entries(settings).filter(([name]) =>
				fields.some((f) => f.name === name && f.scope === scope)
			)
		);
	const connection = await app.connections.create({
		name: extra.name ?? `${provider} test`,
		provider,
		settings: pick('connection'),
		secret: extra.secret
	});
	await app.connections.setProjectTicketing(
		projectKey,
		{ connectionId: connection.id, target: pick('project'), statusMapping: extra.statusMapping },
		'test'
	);
	return connection;
}
