import { expect, test } from '@playwright/test';
import { BASE_URL } from './env.ts';
import { confirmEmail } from './mail.ts';
import { bearerHeaders } from './oauth.ts';

test('an invited person joins a team through the link and loses it when removed', async ({
	page,
	browser
}, testInfo) => {
	const label = testInfo.project.name;
	const key = `TEAM${label[0].toUpperCase()}`;
	const bob = {
		name: 'Bob',
		email: `bob-${label}-${Date.now()}@e2e.test`,
		password: 'bobs long password'
	};

	// The first-run profile dialog would cover the page.
	await page.request.put('/api/v1/profile', {
		headers: bearerHeaders(),
		data: { role: 'developer', codingLevel: 'expert' }
	});

	// Ada creates a team with a project and an invite link.
	await page.goto('/settings/teams');
	await page.waitForLoadState('networkidle');
	await page.getByTestId('team').first().click();
	await expect(page.getByTestId('personal-note')).toBeVisible();
	await page.goto('/settings/teams');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'New team' }).click();
	await page.getByLabel('Name').fill(`Acme ${label}`);
	await page.getByRole('button', { name: 'Create team' }).click();
	await page.waitForURL(/\/settings\/teams\/[\w-]+$/);
	const teamId = page.url().split('/').pop()!;
	const created = await page.request.post('/api/v1/projects', {
		headers: bearerHeaders(),
		data: { key, name: `Shared ${label}`, teamId }
	});
	expect(created.ok()).toBe(true);
	await page.getByRole('button', { name: 'Create invite link' }).click();
	const link = await page.getByTestId('invite-link').inputValue();
	expect(link).toContain('/invite/');

	// Bob has no account: the link leads through signup, email confirmation and sign-in back to the invite.
	const context = await browser.newContext({
		baseURL: BASE_URL,
		storageState: { cookies: [], origins: [] }
	});
	const guest = await context.newPage();
	await guest.goto(link);
	await expect(guest.getByRole('heading', { name: `Join Acme ${label}` })).toBeVisible();
	await guest.getByRole('link', { name: 'Sign up' }).click();
	await guest.getByLabel('Name').fill(bob.name);
	await guest.getByLabel('Email').fill(bob.email);
	await guest.getByLabel('Password').fill(bob.password);
	await guest.getByRole('button', { name: 'Sign up' }).click();
	await guest.waitForURL(/\/login\?notice=check-email/);
	await confirmEmail(guest, bob.email);
	await guest.getByLabel('Email').fill(bob.email);
	await guest.getByLabel('Password').fill(bob.password);
	await guest.getByRole('button', { name: 'Sign in' }).click();
	await guest.waitForURL(/\/invite\//);
	await guest.getByRole('button', { name: 'Join team' }).click();
	await guest.waitForURL(BASE_URL + '/');
	expect((await guest.goto(`/projects/${key}`))?.status()).toBe(200);
	await expect(guest.getByRole('heading', { name: `Shared ${label}` })).toBeVisible();

	// Ada removes Bob: his next request is a 404.
	await page.reload();
	await page.waitForLoadState('networkidle');

	// A team that still holds a project cannot be deleted, and the dialog does not stay open.
	await page.getByRole('button', { name: 'Delete team' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`/settings/teams/${teamId}$`));

	await page
		.getByTestId('member')
		.filter({ hasText: bob.name })
		.getByRole('button', { name: 'Remove' })
		.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
	await expect(page.getByTestId('member').filter({ hasText: bob.name })).toHaveCount(0);
	expect((await guest.goto(`/projects/${key}`))?.status()).toBe(404);
	await context.close();
});
