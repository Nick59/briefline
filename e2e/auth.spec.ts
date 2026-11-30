import { expect, test } from '@playwright/test';
import { USER } from './env.ts';
import { confirmEmail, signIn, signUp } from './mail.ts';
import { bearerHeaders } from './oauth.ts';

// Each flow starts signed out; the shared session of the other specs is never touched.
test.use({ storageState: { cookies: [], origins: [] } });

const unique = (label: string, project: string) =>
	`${label}-${project}-${Date.now()}@e2e.test`.toLowerCase();

test.describe('accounts', () => {
	test('offers no single sign-on button while no provider is configured', async ({ page }) => {
		for (const path of ['/login', '/signup']) {
			await page.goto(path);
			await expect(page.getByRole('heading')).toBeVisible();
			await expect(page.getByRole('link', { name: /^Sign in with/ })).toHaveCount(0);
		}
	});

	test('signs up, confirms the email, signs in and gets a personal team to create projects in', async ({
		page
	}, testInfo) => {
		const user = {
			name: 'Grace',
			email: unique('grace', testInfo.project.name),
			password: 'another long password'
		};
		await signUp(page, user);
		await expect(page.getByRole('status')).toContainText('Check your inbox');

		// A sign-in before the email is confirmed is refused, and offers to resend it.
		await signIn(page, user);
		await expect(page.getByRole('alert')).toContainText('Verify your email');
		await expect(page.getByRole('button', { name: 'Resend the email' })).toBeVisible();

		await confirmEmail(page, user.email);
		await signIn(page, user);
		await page.waitForURL('/');
		await expect(page.getByTestId('user-name').first()).toHaveText('Grace');
		await expect(page.getByText('Storefront')).toHaveCount(0);
	});

	test('refuses a wrong password with one generic message', async ({ page }) => {
		await signIn(page, { email: USER.email, password: 'definitely wrong' });
		await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
		await signIn(page, { email: 'nobody@e2e.test', password: 'definitely wrong' });
		await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
	});

	test('keeps the page it came from through sign-in', async ({ page }) => {
		await page.goto('/settings');
		await page.waitForURL(/\/login\?next=%2Fsettings/);
		await page.getByLabel('Email').fill(USER.email);
		await page.getByLabel('Password').fill(USER.password);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL('/settings');
	});

	test('signs out and is sent to the sign-in page', async ({ page }) => {
		// The first-run profile dialog would cover the menu.
		await page.request.put('/api/v1/profile', {
			headers: bearerHeaders(),
			data: { role: 'developer', codingLevel: 'expert' }
		});
		await signIn(page, USER);
		await page.waitForURL('/');
		await page.waitForLoadState('networkidle');
		const burger = page.getByRole('button', { name: 'Open navigation' });
		if (await burger.isVisible()) await burger.click();
		await page.getByRole('button', { name: 'Sign out' }).last().click();
		await page.waitForURL(/\/login$/);
		await page.goto('/');
		await page.waitForURL(/\/login\?next=%2F/);
	});

	test('answers 404 for another team project, its live stream and its attachments', async ({
		page
	}, testInfo) => {
		const user = {
			name: 'Linus',
			email: unique('linus', testInfo.project.name),
			password: 'yet another password'
		};
		await signUp(page, user);
		await confirmEmail(page, user.email);
		await signIn(page, user);
		await page.waitForURL('/');
		expect((await page.goto('/projects/SHOP'))?.status()).toBe(404);
		expect((await page.request.get('/projects/SHOP/events')).status()).toBe(404);
		expect((await page.request.get('/attachments/does-not-matter')).status()).toBe(404);
		expect((await page.request.get('/quick-jump?query=SHOP')).status()).toBe(200);
		expect(await (await page.request.get('/quick-jump?query=SHOP')).json()).toEqual([]);
	});
});
