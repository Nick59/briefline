import { expect, test } from '@playwright/test';
import { BASE_URL, USER } from './env.ts';

test('REST accepts the login session and attributes writes to the signed-in person', async ({
	page
}) => {
	const project = await page.request.get('/api/v1/projects/SHOP');
	expect(project.status()).toBe(200);
	const { epics } = await project.json();
	const epic = await page.request.get(`/api/v1/epics/${epics[0].key}`);
	expect(epic.status()).toBe(200);
	const { tasks } = await epic.json();

	const result = await page.request.post(`/api/v1/tasks/${tasks[0].key}/comments`, {
		headers: { origin: BASE_URL, 'x-actor': 'e2e:spoofed' },
		data: { body: 'Session-authenticated REST comment' }
	});
	expect(result.status()).toBe(201);
	const comment = await result.json();
	expect(comment).toMatchObject({
		author: { name: USER.name },
		agent: null,
		authorKind: 'human'
	});

	const removed = await page.request.delete(`/api/v1/task-comments/${comment.id}`, {
		headers: { origin: BASE_URL }
	});
	expect(removed.status()).toBe(200);
});

test('REST requires an exact Origin on cookie writes and honors explicit Authorization', async ({
	page
}) => {
	for (const origin of [undefined, 'null', 'https://elsewhere.example']) {
		const headers = origin === undefined ? undefined : { origin };
		const response = await page.request.put('/api/v1/profile', { headers, data: {} });
		expect(response.status()).toBe(403);
		expect(await response.json()).toMatchObject({ error: { code: 'forbidden_origin' } });
	}

	for (const authorization of ['Basic invalid', 'Bearer invalid']) {
		const response = await page.request.get('/api/v1/projects', { headers: { authorization } });
		expect(response.status()).toBe(401);
		expect(await response.json()).toMatchObject({ error: { code: 'unauthorized' } });
	}
});

test('MCP rejects a login cookie and challenges for OAuth', async ({ page }) => {
	const response = await page.request.post('/mcp', { headers: { origin: BASE_URL }, data: {} });
	expect(response.status()).toBe(401);
	expect(response.headers()['www-authenticate']).toContain('scope="mcp"');
});
