import { randomUUID } from 'node:crypto';
import { onTestFinished } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig, type ServerConfig } from '../config.ts';
import { createContainer, type Container } from '../container.ts';
import { SECRET_KEY_ENV } from '../crypto/secrets.ts';
import { asSystem, runAs, setFallbackViewer, type Viewer } from '../core/viewer.ts';
import { FakeMailer } from '../modules/users/mailer.ts';
import { testDb } from './pglite.ts';

/** A throwaway directory, so a test never sweeps the files of a real data directory. */
export const testAttachmentsDir = () => join(tmpdir(), `briefline-attachments-${randomUUID()}`);

export const testConfig = () => ({ ...readConfig({}), attachmentsDir: testAttachmentsDir() });

const TEST_SECRET_KEY = Buffer.alloc(32, 7).toString('base64');
// A cheap scrypt so signing up users does not dominate the suite.
export const TEST_PASSWORD_PARAMS = { N: 16, r: 1, p: 1 };

/** Makes `app` act as a fresh user for the rest of the test. */
export async function useTestUser(app: Container, name = 'Tester') {
	const user = await asSystem(() => newUser(app, name));
	setFallbackViewer(user);
	onTestFinished(() => setFallbackViewer(null));
	return user;
}

/** A verified account with its personal team, ready to act as. */
export async function newUser(
	app: Container,
	name: string,
	email = `${name.toLowerCase()}@test.dev`
) {
	const { user } = await app.users.createUser({
		email,
		name,
		passwordHash: null,
		verified: true
	});
	return (await app.users.viewerOf(user.id))!;
}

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
	const mailer = new FakeMailer();
	const app = createContainer(await testDb(), {
		config: { ...testConfig(), ...config },
		env: { [SECRET_KEY_ENV]: TEST_SECRET_KEY, ...env },
		fetch: fetchImpl,
		clock,
		mailer,
		passwordParams: TEST_PASSWORD_PARAMS
	});
	await app.presence.load();
	// Tests act as this user unless they switch with `as`; scoped queries still fail without any viewer.
	const user = await useTestUser(app);
	// Background pushes must not write into the next test's recycled database.
	onTestFinished(async () => {
		await app.ticketing.idle();
		await app.ticketPull.idle();
		await app.users.idle();
	});
	const as = <T>(viewer: Viewer, fn: () => T): T => runAs(viewer, fn);
	return { app, calls, mailer, user, as };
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
		secret: extra.secret ?? 'test-secret'
	});
	await app.connections.setProjectTicketing(
		projectKey,
		{ connectionId: connection.id, target: pick('project'), statusMapping: extra.statusMapping },
		'test'
	);
	return connection;
}
