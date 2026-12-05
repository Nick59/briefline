import { describe, expect, it } from 'vitest';
import { newUser, testApp } from '../testing/app.ts';
import { all } from '../db/connection.ts';
import { hashToken, SESSION_TTL_MS, SessionStore } from './sessions.ts';

async function setup() {
	const { app, user } = await testApp();
	const time = { now: Date.parse('2026-01-01T00:00:00Z') };
	const store = new SessionStore(app.db, () => time.now);
	return { app, user, store, time };
}

describe('SessionStore', () => {
	it('resolves a live session, and stores only the hash of its token', async () => {
		const { app, user, store } = await setup();
		const { token } = await store.create(user.userId);
		expect(await store.resolve(token)).toBe(user.userId);
		expect(await store.resolve('not-a-token')).toBeNull();
		expect(await store.resolve(undefined)).toBeNull();
		const rows = await all<{ token_hash: string }>(app.db, 'SELECT token_hash FROM login_sessions');
		expect(rows).toEqual([{ token_hash: hashToken(token) }]);
		expect(JSON.stringify(rows)).not.toContain(token);
	});

	it('does not resolve an expired session', async () => {
		const { user, store, time } = await setup();
		const { token } = await store.create(user.userId);
		time.now += SESSION_TTL_MS - 1;
		expect(await store.resolve(token)).toBe(user.userId);
		time.now += 1;
		expect(await store.resolve(token)).toBeNull();
	});

	it('ends one session on logout and every session of a user on a password reset', async () => {
		const { app, user, store } = await setup();
		const other = await newUser(app, 'Other');
		const a = await store.create(user.userId);
		const b = await store.create(user.userId);
		const c = await store.create(other.userId);
		await store.destroy(a.token);
		expect(await store.resolve(a.token)).toBeNull();
		expect(await store.resolve(b.token)).toBe(user.userId);
		await store.destroyAll(user.userId);
		expect(await store.resolve(b.token)).toBeNull();
		expect(await store.resolve(c.token)).toBe(other.userId);
	});

	it('purges expired sessions', async () => {
		const { app, user, store, time } = await setup();
		await store.create(user.userId);
		time.now += SESSION_TTL_MS + 1;
		await store.purge();
		expect(await all(app.db, 'SELECT 1 FROM login_sessions')).toEqual([]);
	});
});
