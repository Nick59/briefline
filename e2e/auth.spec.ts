import { expect, test } from '@playwright/test';
import { BASE_URL, USER } from './env.ts';
import {
	choosePassword,
	completeSignup,
	fillRegisterScreen,
	fillTeamScreen,
	lastMailLink,
	register,
	requestSignupLink,
	signIn,
	waitForMailLink
} from './mail.ts';

// Each flow starts signed out; the shared session of the other specs is never touched.
test.use({ storageState: { cookies: [], origins: [] } });

const unique = (label: string, project: string) =>
	`${label}-${project}-${Date.now()}@e2e.test`.toLowerCase();

test.describe('accounts', () => {
	test('offers no single sign-on button while no provider is configured', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByRole('heading')).toBeVisible();
		await expect(page.getByRole('link', { name: /^Sign in with/ })).toHaveCount(0);
	});

	test('registers through the mailed link and gets a personal team to create projects in', async ({
		page
	}, testInfo) => {
		const user = {
			name: 'Grace',
			email: unique('grace', testInfo.project.name),
			password: 'another long password'
		};
		await register(page, user);
		await page.waitForURL('/');
		await expect(page.getByTestId('user-name').first()).toHaveText('Grace');
		await expect(page.getByText('Storefront')).toHaveCount(0);
	});

	test('keeps the create button off while the password is weak', async ({ page }, testInfo) => {
		const email = unique('weak', testInfo.project.name);
		await page.goto('/login');
		await requestSignupLink(page, email);
		await page.goto(await waitForMailLink(email));
		await page.getByLabel('Password', { exact: true }).fill('password1234');
		await expect(page.getByText(/Strength: (Too weak|Weak)/)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled();
		await page.getByLabel('Password', { exact: true }).fill('Pelican-Granite-Orbit-48');
		await expect(page.getByText(/Strength: (Strong|Very strong)/)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled();
	});

	test('requires the register screen before anything else, then lands on the page', async ({
		page
	}, testInfo) => {
		const user = {
			name: 'Hedy',
			email: unique('hedy', testInfo.project.name),
			password: 'Heron-Basalt-Ember-35'
		};
		await page.goto('/login');
		await requestSignupLink(page, user.email);
		await choosePassword(page, user);
		await page.goto('/settings');
		await page.waitForURL(/\/welcome\?next=%2Fsettings/);
		await fillRegisterScreen(page, user);
		await page.waitForURL(/\/welcome\/team\?next=%2Fsettings/);
		await fillTeamScreen(page, user);
		await page.waitForURL('/settings');
		await expect(page.getByTestId('user-name').first()).toHaveText('Hedy');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.goto('/welcome?next=%2Finbox');
		await page.waitForURL('/inbox');
	});

	test('sends a forged password-step cookie back to the sign-in page', async ({
		page,
		context
	}) => {
		await context.addCookies([
			{ name: 'login_email', value: USER.email, url: BASE_URL + '/login' }
		]);
		await page.goto('/login/password');
		await page.waitForURL(/\/login(\?|$)/);
		await expect(page.getByLabel('Email')).toHaveValue('');
	});

	test('shows the email read-only on the password step and Change account goes back', async ({
		page
	}) => {
		await page.goto('/login');
		await page.getByLabel('Email').fill(USER.email);
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.waitForURL(/\/login\/password/);
		await expect(page.getByLabel('Email')).toHaveValue(USER.email);
		await expect(page.getByLabel('Email')).toHaveJSProperty('readOnly', true);
		await page.getByRole('link', { name: 'Change account' }).click();
		await page.waitForURL(/\/login$/);
		await expect(page.getByLabel('Email')).toHaveValue('');
		await page.goto('/login/password');
		await page.waitForURL(/\/login(\?|$)/);
	});

	test('refuses a wrong password with one generic message', async ({ page }) => {
		await signIn(page, { email: USER.email, password: 'definitely wrong' });
		await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
	});

	test('sends the password step to the sign-in page without the email cookie', async ({ page }) => {
		await page.goto('/login/password?next=%2Fsettings');
		await page.waitForURL(/\/login\?next=%2Fsettings/);
	});

	test('a used signup link leads to the invalid-link notice', async ({ page }, testInfo) => {
		const user = {
			name: 'Reuse',
			email: unique('reuse', testInfo.project.name),
			password: 'a reused long password'
		};
		await register(page, user);
		const link = lastMailLink(user.email);
		await page.context().clearCookies();
		await page.goto(link);
		await page.waitForURL(/\/login\?notice=invalid-link/);
		await expect(page.getByRole('status')).toContainText('invalid or has expired');
	});

	test('sends a signed-in person away from the login, password and signup pages', async ({
		page
	}, testInfo) => {
		const user = {
			name: 'Signed',
			email: unique('signed', testInfo.project.name),
			password: 'a signed in password'
		};
		await page.goto('/login');
		await requestSignupLink(page, user.email);
		const link = lastMailLink(user.email);
		await completeSignup(page, user);
		for (const path of ['/login', '/login/password', link.replace(/^https?:\/\/[^/]+/, '')]) {
			await page.goto(path);
			await page.waitForURL('/');
		}
	});

	test('keeps the page it came from through sign-in', async ({ page }) => {
		await page.goto('/settings');
		await page.waitForURL(/\/login\?next=%2Fsettings/);
		await page.getByLabel('Email').fill(USER.email);
		await page.getByRole('button', { name: 'Continue' }).click();
		await page.waitForURL(/\/login\/password\?next=%2Fsettings/);
		await page.getByLabel('Password', { exact: true }).fill(USER.password);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL('/settings');
	});

	test('signs out and is sent to the sign-in page', async ({ page }) => {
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
		await register(page, user);
		await page.waitForURL('/');
		expect((await page.goto('/projects/SHOP'))?.status()).toBe(404);
		expect((await page.request.get('/projects/SHOP/events')).status()).toBe(404);
		expect((await page.request.get('/attachments/does-not-matter')).status()).toBe(404);
		expect((await page.request.get('/quick-jump?query=SHOP')).status()).toBe(200);
		expect(await (await page.request.get('/quick-jump?query=SHOP')).json()).toEqual([]);
	});
});
