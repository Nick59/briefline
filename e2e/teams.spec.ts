import { expect, test } from '@playwright/test';
import { BASE_URL } from './env.ts';
import { completeSignup, requestSignupLink, waitForMailLink } from './mail.ts';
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

	// Ada creates a team with a project and invites Bob by email.
	await page.goto('/teams');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'New team' }).click();
	await page.getByLabel('Name').fill(`Acme ${label}`);
	await page.getByRole('button', { name: 'Create team' }).click();
	await page.waitForURL(/\/teams\/[\w-]+$/);
	const teamId = page.url().split('/').pop()!;
	const created = await page.request.put('/api/v1/projects', {
		headers: bearerHeaders(),
		data: { key, name: `Shared ${label}`, teamId }
	});
	expect(created.ok()).toBe(true);
	await page.getByLabel('Email address').fill(bob.email);
	await page.getByRole('button', { name: 'Send invite' }).click();
	await expect(page.getByTestId('invite').filter({ hasText: bob.email })).toBeVisible();
	const link = await waitForMailLink(bob.email);
	expect(link).toContain('/invite/');

	// Resending rotates the link: the first one is dead, the mailed second one works.
	await page.getByRole('button', { name: `Invite actions for ${bob.email}` }).click();
	await page.getByRole('menuitem', { name: 'Resend invite' }).click();
	await expect.poll(() => waitForMailLink(bob.email)).not.toBe(link);
	const resent = await waitForMailLink(bob.email);

	// Bob has no account: the link leads through a mailed signup link back to the invite.
	const context = await browser.newContext({
		baseURL: BASE_URL,
		storageState: { cookies: [], origins: [] }
	});
	const guest = await context.newPage();
	expect((await guest.goto(link))?.status()).toBe(410);
	await guest.goto(resent);
	await expect(guest.getByRole('heading', { name: `Join Acme ${label}` })).toBeVisible();
	await guest.getByRole('link', { name: 'Continue' }).click();
	await requestSignupLink(guest, bob.email);
	await completeSignup(guest, bob);
	await guest.waitForURL(/\/invite\//);
	await guest.getByRole('button', { name: 'Join team' }).click();
	await guest.waitForURL('/');
	expect((await guest.goto(`/projects/${key}`))?.status()).toBe(200);
	await expect(guest.getByRole('heading', { name: `Shared ${label}` })).toBeVisible();

	// Ada removes Bob: his next request is a 404.
	await page.reload();
	await page.waitForLoadState('networkidle');

	// A team that still holds a project cannot be deleted, and the dialog does not stay open.
	await page.getByRole('button', { name: 'Delete team' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(page).toHaveURL(new RegExp(`/teams/${teamId}$`));

	await page
		.getByTestId('member')
		.filter({ hasText: bob.name })
		.getByRole('button', { name: 'Remove' })
		.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
	await expect(page.getByTestId('member').filter({ hasText: bob.name })).toHaveCount(0);
	expect((await guest.goto(`/projects/${key}`))?.status()).toBe(404);
	await context.close();

	// Both team headings and their projects share the short landscape navigation list.
	await page.setViewportSize({ width: 844, height: 390 });
	await page.getByRole('button', { name: 'Open navigation' }).tap();
	const nav = page.getByRole('dialog', { name: 'Navigation' });
	await nav.getByRole('link', { name: /Storefront/ }).tap();
	await expect(page).toHaveURL('/projects/SHOP');
	await page.getByRole('button', { name: 'Open navigation' }).tap();
	await nav.getByRole('link', { name: new RegExp('Shared ' + label) }).tap();
	await expect(page).toHaveURL('/projects/' + key);
});
