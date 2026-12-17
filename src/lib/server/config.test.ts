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

	it('enables Turnstile only when the site key and the secret are both set', () => {
		expect(readConfig({ TURNSTILE_SITE_KEY: 'k' }).turnstile).toBeNull();
		expect(readConfig({ TURNSTILE_SECRET: 's' }).turnstile).toBeNull();
		expect(readConfig({ TURNSTILE_SITE_KEY: 'k', TURNSTILE_SECRET: 's' }).turnstile).toEqual({
			siteKey: 'k',
			secret: 's'
		});
	});

	it('uses defaults for an empty env', () => {
		expect(readConfig({})).toMatchObject({
			publicUrl: null,
			seedDemo: true,
			attachmentsDir: 'data/attachments'
		});
	});

	const production = {
		PM_PUBLIC_URL: 'https://b.example',
		SMTP_HOST: 'smtp',
		SMTP_FROM: 'a@b.c',
		BRIEFLINE_SECRET_KEY: 'key'
	};

	it('refuses to start in production without a public URL', () => {
		expect(() => readConfig({ ...production, PM_PUBLIC_URL: '' }, true)).toThrow('PM_PUBLIC_URL');
		expect(readConfig(production, true).publicUrl).toBe('https://b.example');
	});

	it('refuses to start in production without SMTP', () => {
		expect(() => readConfig({ PM_PUBLIC_URL: 'https://b.example' }, true)).toThrow('SMTP_HOST');
	});

	it('refuses to start in production without the secret key', () => {
		expect(() => readConfig({ ...production, BRIEFLINE_SECRET_KEY: undefined }, true)).toThrow(
			'BRIEFLINE_SECRET_KEY must be set in production'
		);
	});

	it('refuses a plain-http issuer in production unless it is loopback', () => {
		const sso = { OIDC_CLIENT_ID: 'id', OIDC_CLIENT_SECRET: 's' };
		expect(() =>
			readConfig({ ...production, ...sso, OIDC_ISSUER: 'http://idp.example' }, true)
		).toThrow('OIDC_ISSUER');
		expect(
			readConfig({ ...production, ...sso, OIDC_ISSUER: 'http://localhost:8080' }, true).oidc
		).not.toBeNull();
		expect(readConfig({ ...sso, OIDC_ISSUER: 'http://idp.example' }).oidc).not.toBeNull();
	});
});
