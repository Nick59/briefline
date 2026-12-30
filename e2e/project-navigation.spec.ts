import { expect, test } from '@playwright/test';
import { bearerHeaders } from './oauth.ts';

test('create a project from Sessions using the navigation sheet', async ({ page }, testInfo) => {
	const key = 'NAV' + testInfo.project.name[0].toUpperCase();
	const name = 'Navigation ' + testInfo.project.name;
	await page.goto('/sessions');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Open navigation' }).tap();
	const nav = page.getByRole('dialog', { name: 'Navigation' });
	await nav.getByRole('button', { name: 'New project' }).tap();
	const dialog = page.getByRole('dialog', { name: 'New project' });
	await dialog.getByLabel('Name').fill(name);
	await dialog.getByLabel('Key').fill(key);
	const submitted = page.waitForResponse(
		(response) =>
			response.request().method() === 'PUT' &&
			new URL(response.url()).pathname === '/api/v1/projects'
	);
	await dialog.getByRole('button', { name: 'Create project' }).tap();
	const response = await submitted;
	expect(response.status(), response.url()).toBe(200);
	try {
		const { teamSlug } = await response.json();
		await expect(page).toHaveURL(`/projects/${teamSlug}/${key}`);
		await expect(nav).toBeHidden();
		await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
		await page.getByRole('button', { name: 'Open navigation' }).tap();
		await expect(nav.getByRole('link', { name: new RegExp(name) })).toBeVisible();
	} finally {
		await page.request.delete('/api/v1/projects/' + key, { headers: bearerHeaders() });
	}
});
