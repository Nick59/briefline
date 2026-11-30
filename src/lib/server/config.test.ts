import { describe, expect, it } from 'vitest';
import { readConfig } from './config.ts';

describe('readConfig', () => {
	it('reads settings from the env object it is given', () => {
		const config = readConfig({
			PM_PUBLIC_URL: 'https://briefline.example/',
			ANTHROPIC_API_KEY: 'key',
			DATABASE_URL: 'postgres://db/x',
			PM_SEED_DEMO: 'false'
		});
		expect(config).toMatchObject({
			publicUrl: 'https://briefline.example',
			anthropicApiKey: 'key',
			databaseUrl: 'postgres://db/x',
			seedDemo: false
		});
	});

	it('configures single sign-on only when issuer, client id and secret are all set', () => {
		const oidc = { OIDC_ISSUER: 'https://idp.example', OIDC_CLIENT_ID: 'id' };
		expect(readConfig(oidc).oidc).toBeNull();
		expect(readConfig({ ...oidc, OIDC_CLIENT_SECRET: 's' }).oidc).toEqual({
			issuer: 'https://idp.example',
			clientId: 'id',
			clientSecret: 's',
			name: null
		});
		expect(readConfig({ ...oidc, OIDC_CLIENT_SECRET: 's', OIDC_NAME: 'Okta' }).oidc?.name).toBe(
			'Okta'
		);
	});

	it('uses defaults for an empty env', () => {
		expect(readConfig({})).toMatchObject({
			publicUrl: null,
			seedDemo: true,
			attachmentsDir: 'data/attachments'
		});
	});

	it('refuses to start in production without a public URL', () => {
		expect(() => readConfig({}, true)).toThrow('PM_PUBLIC_URL');
		expect(readConfig({ PM_PUBLIC_URL: 'https://b.example' }, true).publicUrl).toBe(
			'https://b.example'
		);
	});
});
