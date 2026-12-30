import { expect, it } from 'vitest';
import { all } from '../../db/connection.ts';
import { testApp } from '../../testing/app.ts';

it('resumes active accounts without starting signup for stale remembered addresses', async () => {
	const { app, mailer } = await testApp();
	const email = 'resume@example.com';
	const stale = 'stale@example.com';
	const request = { baseUrl: 'http://briefline.test', resume: true };
	await app.users.createUser({ email, name: 'Resume user', passwordHash: null });

	await expect(app.users.identify(email, request)).resolves.toEqual({ known: true });
	await expect(app.users.identify(stale, request)).resolves.toEqual({ known: false });
	await app.users.idle();

	expect(mailer.sent).toEqual([]);
	expect(await all(app.db, 'SELECT id FROM users WHERE email = :stale', { stale })).toEqual([]);
});
