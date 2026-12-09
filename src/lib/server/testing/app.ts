import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { onTestFinished } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ConfigureTeamTicketingInput } from '#lib/shared/domain/schemas.ts';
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

/** An account with its personal team, ready to act as. */
export async function newUser(
	app: Container,
	name: string,
	email = `${name.toLowerCase()}@test.dev`
) {
	const { user } = await app.users.createUser({
		email,
		name,
		passwordHash: null
	});
	return (await app.users.viewerOf(user.id))!;
}

/** A new user who also belongs to `owner`'s teams, so they see the same projects. */
export async function newTeammate(app: Container, owner: Viewer, name: string) {
	const user = await newUser(app, name);
	for (const teamId of owner.teamIds)
		await app.db.executor.query(
			"INSERT INTO team_members (team_id, user_id, role, created_at) VALUES ($1, $2, 'member', 't')",
			[teamId, user.userId]
		);
	return (await app.users.viewerOf(user.userId))!;
}

/** The owner invites `member` by email and the member follows the mailed link. */
export async function joinTeam(
	app: Container,
	mailer: FakeMailer,
	owner: Viewer,
	teamId: string,
	member: Viewer
) {
	const { rows } = await app.db.executor.query('SELECT email FROM users WHERE id = $1', [
		member.userId
	]);
	const email = (rows[0] as { email: string }).email;
	await runAs(owner, () => app.teams.inviteByEmail(teamId, email, TEST_ORIGIN));
	await app.teams.idle();
	await runAs(member, () => app.teams.join(mailer.linkTo(email.toLowerCase())!.split('/').pop()!));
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
		await app.teams.idle();
	});
	const as = <T>(viewer: Viewer, fn: () => T): T => runAs(viewer, fn);
	return { app, calls, mailer, user, as };
}

export type TestApp = Awaited<ReturnType<typeof testApp>>['app'];

/** Creates a connection and selects it for the team of the project. Flat settings are split by field scope. */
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
	const teamId = (await app.projects.get(projectKey)).teamId;
	const connection = await app.connections.create({
		teamId,
		name: extra.name ?? `${provider} test`,
		provider,
		settings: pick('connection'),
		secret: extra.secret ?? 'test-secret'
	});
	await app.teamTicketing.configure(teamId, {
		connectionId: connection.id,
		target: pick('project'),
		statusMapping: extra.statusMapping
	});
	return connection;
}

export const teamIdOf = async (app: TestApp, projectKey: string) =>
	(await app.projects.get(projectKey)).teamId;

/** Changes some options of the ticketing of the project's team and keeps the rest. */
export async function updateTicketing(
	app: TestApp,
	projectKey: string,
	patch: Partial<ConfigureTeamTicketingInput>
) {
	const teamId = (await app.projects.get(projectKey)).teamId;
	const current = await app.teamTicketing.get(teamId);
	return await app.teamTicketing.configure(teamId, {
		...current,
		connectionId: current.connectionId!,
		...patch
	});
}

/** Creates a team owned by the test user, who sees it from then on. */
export async function ownedTeam(app: TestApp, user: Viewer, name: string) {
	const team = await app.teams.create(name);
	setFallbackViewer((await app.users.viewerOf(user.userId))!);
	return team;
}

export const TEST_ORIGIN = 'https://briefline.test';

/** Walks the real authorization-code flow for `viewer` and returns the issued tokens. */
export async function oauthLogin(
	app: TestApp,
	viewer: Viewer,
	{ redirectUri = 'https://agent.test/callback' } = {}
) {
	const registered = await app.oauth.register({
		client_name: 'Test agent',
		redirect_uris: [redirectUri]
	});
	const clientId = registered.client_id as string;
	const verifier = randomBytes(32).toString('base64url');
	const params = new Map([
		['client_id', clientId],
		['redirect_uri', redirectUri],
		['response_type', 'code'],
		['state', 'xyz'],
		['code_challenge', createHash('sha256').update(verifier).digest('base64url')],
		['code_challenge_method', 'S256']
	]);
	const check = await app.oauth.checkAuthorize((name) => params.get(name), TEST_ORIGIN);
	if (check.kind !== 'ok') throw new Error(`authorize failed: ${JSON.stringify(check)}`);
	const location = await runAs(viewer, () => app.oauth.approve(check));
	const code = new URL(location).searchParams.get('code')!;
	const tokens = await app.oauth.token(
		formOf({
			grant_type: 'authorization_code',
			client_id: clientId,
			code,
			redirect_uri: redirectUri,
			code_verifier: verifier
		}),
		TEST_ORIGIN,
		'test'
	);
	return { ...tokens, clientId, verifier, code, redirectUri };
}

export const formOf = (values: Record<string, string>) => (name: string) => values[name];

export const bearer = (token: string) => new Headers({ authorization: `Bearer ${token}` });

/** The viewer an access token resolves to on the machine endpoints. */
export async function viewerOfToken(app: TestApp, token: string) {
	return await app.oauth.resolveBearer(bearer(token), TEST_ORIGIN);
}
