import { chromium, type FullConfig } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { BASE_URL, DATA_DIR, STATE_FILE, TOKEN_FILE, USER } from './env.ts';
import { confirmEmail, signIn, signUp } from './mail.ts';
import { connectApp } from './oauth.ts';

/** The first account created gets the demo project, so every spec runs as that account. */
export default async function globalSetup(_config: FullConfig) {
	const browser = await chromium.launch();
	const context = await browser.newContext({ baseURL: BASE_URL });
	const page = await context.newPage();
	await signUp(page, USER);
	await confirmEmail(page, USER.email);
	await signIn(page, USER);
	await page.waitForURL(BASE_URL + '/');
	await context.storageState({ path: STATE_FILE });
	// API seeding uses a bearer from the real OAuth flow; the cookie is ignored on /api and /mcp.
	const tokens = await connectApp(page, 'E2E setup');
	await mkdir(DATA_DIR, { recursive: true });
	await writeFile(TOKEN_FILE, JSON.stringify(tokens));
	await browser.close();
}
