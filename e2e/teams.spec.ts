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
	const shared = await created.json();
	const sharedPath = `/projects/${shared.teamSlug}/${key}`;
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
	await expect(guest).toHaveURL(sharedPath);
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
	expect((await guest.goto(sharedPath))?.status()).toBe(404);
	await context.close();

	// Both team headings and their projects share the short landscape navigation list.
	await page.setViewportSize({ width: 844, height: 390 });
	await page.getByRole('button', { name: 'Open navigation' }).tap();
	const nav = page.getByRole('dialog', { name: 'Navigation' });
	await nav.getByRole('link', { name: /Storefront/ }).tap();
	await expect(page).toHaveURL(/\/projects\/[^/]+\/SHOP$/);
	await page.getByRole('button', { name: 'Open navigation' }).tap();
	await nav.getByRole('link', { name: new RegExp('Shared ' + label) }).tap();
	await expect(page).toHaveURL(sharedPath);
});

test('the same project, epic and task keys open the correct team', async ({ page }, testInfo) => {
	const key = `SAME${testInfo.project.name[0].toUpperCase()}`;
	const headers = bearerHeaders();
	await page.goto('/teams');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'New team' }).click();
	await page.getByLabel('Name').fill(`Second ${testInfo.project.name}`);
	await page.getByRole('button', { name: 'Create team' }).click();
	await page.waitForURL(/\/teams\/[\w-]+$/);
	const teamId = page.url().split('/').pop()!;
	const create = (name: string, teamId?: string) =>
		page.request.put('/api/v1/projects', { headers, data: { key, name, teamId } });
	const first = await create('Original');
	const second = await create('Second', teamId);
	expect(first.status()).toBe(200);
	expect(second.status()).toBe(200);
	const projects = [await first.json(), await second.json()];
	try {
		expect(projects[0].teamSlug).not.toBe(projects[1].teamSlug);
		expect((await create('Duplicate', teamId)).status()).toBe(409);
		expect((await page.request.get(`/projects/${key}`)).status()).toBe(409);
		for (const { id, name } of projects) {
			const epic = await page.request.post(`/api/v1/projects/${id}/epics`, {
				headers,
				data: { title: `${name} epic`, tasks: [{ title: `${name} task` }] }
			});
			expect(epic.ok()).toBeTruthy();
		}
		for (const { name, teamSlug } of projects) {
			const path = `/projects/${teamSlug}/${key}`;
			await page.goto(path);
			await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
			await page.goto(`${path}/epics/${key}-E1/tasks/${key}-1`);
			await expect(page.getByRole('heading', { name: `${name} task`, exact: true })).toBeVisible();
		}
	} finally {
		for (const { id } of projects) await page.request.delete(`/api/v1/projects/${id}`, { headers });
	}
});
