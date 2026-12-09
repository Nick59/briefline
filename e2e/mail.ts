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

type NewUser = { name: string; email: string; password: string };

/** Registers through the mailed link, the register and team screens included, and ends up signed in on `/`. */
export async function register(page: Page, user: NewUser): Promise<void> {
	await page.goto('/login');
	await requestSignupLink(page, user.email);
	await completeSignup(page, user);
	await page.goto('/');
}

export async function requestSignupLink(page: Page, email: string): Promise<void> {
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
}

/** Opens the mailed link and sets the password; ends on the register screen. */
export async function choosePassword(page: Page, user: NewUser): Promise<void> {
	await page.goto(await waitForMailLink(user.email));
	await page.getByLabel('Password', { exact: true }).fill(user.password);
	await page.getByRole('button', { name: 'Create account' }).click();
	await page.waitForURL(/\/welcome/);
}

export async function fillRegisterScreen(page: Page, user: { name: string }): Promise<void> {
	await page.getByLabel('Name').fill(user.name);
	await page.getByRole('radio', { name: 'Developer' }).check();
	await page.getByRole('radio', { name: /Expert/ }).check();
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForURL((url) => url.pathname !== '/welcome');
}

/** Names the team the person must own before anything else. */
export async function fillTeamScreen(page: Page, user: { name: string }): Promise<void> {
	await page.getByLabel('Team name').fill(`${user.name} team`);
	await page.getByRole('button', { name: 'Create team' }).click();
	await page.waitForURL((url) => url.pathname !== '/welcome/team');
}

/** Skips the team step when the sign-up continues to an invite, which the gate lets through. */
export async function completeSignup(page: Page, user: NewUser): Promise<void> {
	await choosePassword(page, user);
	await fillRegisterScreen(page, user);
	if (new URL(page.url()).pathname === '/welcome/team') await fillTeamScreen(page, user);
}

export async function signIn(page: Page, user: { email: string; password: string }) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(user.email);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForURL(/\/login\/password/);
	await page.getByLabel('Password', { exact: true }).fill(user.password);
	await page.getByRole('button', { name: 'Sign in' }).click();
}
