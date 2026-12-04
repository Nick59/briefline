import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { MAIL_FILE } from './env.ts';

/** The server prints mail to its log and appends it here when SMTP is not configured. */
export function lastMailLink(to: string): string {
	const lines = readFileSync(MAIL_FILE, 'utf8').trim().split('\n');
	for (const line of lines.reverse()) {
		const mail = JSON.parse(line) as { to: string; text: string };
		const link = mail.to === to && mail.text.match(/https?:\/\/\S+/)?.[0];
		if (link) return link;
	}
	throw new Error(`No mail sent to ${to}`);
}

/** Waits for the message: the server sends it after answering the form. */
export async function waitForMailLink(to: string): Promise<string> {
	await expect
		.poll(() => {
			try {
				return lastMailLink(to);
			} catch {
				return '';
			}
		})
		.not.toBe('');
	return lastMailLink(to);
}

/** Registers through the mailed link and ends up signed in. */
export async function register(
	page: Page,
	user: { name: string; email: string; password: string }
): Promise<void> {
	await page.goto('/login');
	await requestSignupLink(page, user.email);
	await completeSignup(page, user);
}

export async function requestSignupLink(page: Page, email: string): Promise<void> {
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
}

export async function completeSignup(
	page: Page,
	user: { name: string; email: string; password: string }
): Promise<void> {
	await page.goto(await waitForMailLink(user.email));
	await page.getByLabel('Name').fill(user.name);
	await page.getByLabel('Password').fill(user.password);
	await page.getByRole('button', { name: 'Create account' }).click();
	await page.waitForURL((url) => !url.pathname.startsWith('/signup/'));
}

export async function signIn(page: Page, user: { email: string; password: string }) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(user.email);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForURL(/\/login\/password/);
	await page.getByLabel('Password').fill(user.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
}
