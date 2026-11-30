import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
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

export async function signUp(
	page: Page,
	user: { name: string; email: string; password: string }
): Promise<void> {
	await page.goto('/signup');
	await page.getByLabel('Name').fill(user.name);
	await page.getByLabel('Email').fill(user.email);
	await page.getByLabel('Password').fill(user.password);
	await page.getByRole('button', { name: 'Sign up' }).click();
	await page.waitForURL(/\/login\?notice=check-email/);
}

export async function confirmEmail(page: Page, email: string): Promise<void> {
	await page.goto(lastMailLink(email));
	await page.getByRole('button', { name: 'Confirm email address' }).click();
	await page.waitForURL(/\/login\?notice=verified/);
}

export async function signIn(page: Page, user: { email: string; password: string }) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(user.email);
	await page.getByLabel('Password').fill(user.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
}
