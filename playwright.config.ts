import { defineConfig, devices } from '@playwright/test';
import { BASE_URL, DATA_DIR, MAIL_FILE, PORT, STATE_FILE } from './e2e/env.ts';

const dataDir = DATA_DIR;
const databaseUrl =
	process.env.E2E_DATABASE_URL ?? 'postgres://briefline:briefline@localhost:5432/briefline_e2e';

const chromium = (width: number, height: number) => ({
	...devices['Pixel 5'],
	viewport: { width, height },
	hasTouch: true,
	isMobile: true
});

export default defineConfig({
	testDir: 'e2e',
	outputDir: 'test-results',
	reporter: [['list'], ['html', { open: 'never' }]],
	workers: 1,
	timeout: 20_000,
	expect: { timeout: 5_000 },
	globalSetup: './e2e/global-setup.ts',
	use: {
		baseURL: BASE_URL,
		actionTimeout: 5_000,
		storageState: STATE_FILE
	},
	projects: [
		{ name: 'compact', use: chromium(320, 568), testMatch: /responsive\.spec\.ts/ },
		{ name: 'mobile', use: chromium(360, 740) },
		{ name: 'phone', use: chromium(390, 844) },
		{ name: 'tablet', use: { ...chromium(768, 1024) } }
	],
	webServer: {
		command: `node e2e/reset-db.ts && rm -rf ${dataDir} && mkdir -p ${dataDir} && pnpm exec vite dev --port ${PORT} --strictPort`,
		url: BASE_URL,
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			E2E_DATABASE_URL: databaseUrl,
			DATABASE_URL: databaseUrl,
			BRIEFLINE_ATTACHMENTS_DIR: `${dataDir}/attachments`,
			BRIEFLINE_MAIL_FILE: MAIL_FILE,
			// Empty values win over a developer's .env, so mail goes to the file the specs read.
			// Every spec shares one client address and signs in through the throttled identify step.
			BRIEFLINE_REQUEST_LIMIT: '1000',
			SMTP_HOST: '',
			SMTP_FROM: '',
			BRIEFLINE_SECRET_KEY: Buffer.alloc(32, 9).toString('base64'),
			PM_SEED_DEMO: 'true',
			PM_PUBLIC_URL: BASE_URL
		}
	}
});
