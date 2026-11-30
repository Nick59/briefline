import { describe, expect, it } from 'vitest';
import { asSystem } from '../core/viewer.ts';
import { newUser, testApp } from '../testing/app.ts';
import { tokenViewer } from './principal.ts';

const bearer = (token: string) => new Headers({ authorization: `Bearer ${token}` });

describe('tokenViewer', () => {
	it('acts as the oldest account for the right token', async () => {
		const { app, user } = await testApp();
		await newUser(app, 'Later');
		const viewer = await asSystem(() => tokenViewer(app, bearer('secret'), 'secret'));
		expect(viewer).toEqual(user);
	});

	it('gives no viewer for a wrong token, no token header, or no configured token', async () => {
		const { app } = await testApp();
		const check = (headers: Headers, token: string | null) =>
			asSystem(() => tokenViewer(app, headers, token));
		expect(await check(bearer('wrong'), 'secret')).toBeNull();
		expect(await check(new Headers(), 'secret')).toBeNull();
		expect(await check(bearer(''), '')).toBeNull();
		expect(await check(bearer('secret'), null)).toBeNull();
	});

	it('gives no viewer while no account exists', async () => {
		const { app, db } = await testApp().then(async (ctx) => ({ ...ctx, db: ctx.app.db }));
		await db.executor.query('DELETE FROM teams', []);
		await db.executor.query('DELETE FROM users', []);
		expect(await asSystem(() => tokenViewer(app, bearer('secret'), 'secret'))).toBeNull();
	});
});
