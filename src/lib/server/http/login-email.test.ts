import type { Cookies } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSecretBox } from '../crypto/secrets.ts';
import { getLoginEmail, LOGIN_EMAIL_COOKIE, setLoginEmail } from './login-email.ts';

const box = createSecretBox(Buffer.alloc(32, 7).toString('base64'));
const url = new URL('http://briefline.test/login');

function jar() {
	const store = new Map<string, string>();
	const cookies = {
		get: (name: string) => store.get(name),
		set: (name: string, value: string) => void store.set(name, value),
		delete: (name: string) => void store.delete(name)
	} as unknown as Cookies;
	return { store, cookies };
}

afterEach(() => vi.useRealTimers());

describe('login email cookie', () => {
	it('returns the address that was set', () => {
		const { cookies } = jar();
		setLoginEmail(cookies, url, box, 'ada@example.com');
		expect(getLoginEmail(cookies, box)).toEqual({ email: 'ada@example.com', rememberMe: false });
	});

	it('returns the saved preference', () => {
		const { cookies } = jar();
		setLoginEmail(cookies, url, box, 'ada@example.com', true);
		expect(getLoginEmail(cookies, box)).toEqual({ email: 'ada@example.com', rememberMe: true });
	});

	it('treats a plain or forged value as missing', () => {
		const { cookies, store } = jar();
		store.set(LOGIN_EMAIL_COOKIE, 'evil@example.com');
		expect(getLoginEmail(cookies, box)).toBeUndefined();
		store.set(LOGIN_EMAIL_COOKIE, box.encrypt('evil@example.com'));
		expect(getLoginEmail(cookies, box)).toBeUndefined();
	});

	it('treats an edited sealed value as missing', () => {
		const { cookies, store } = jar();
		setLoginEmail(cookies, url, box, 'ada@example.com');
		const sealed = store.get(LOGIN_EMAIL_COOKIE)!;
		store.set(LOGIN_EMAIL_COOKIE, sealed.slice(0, -2) + (sealed.endsWith('AA') ? 'BB' : 'AA'));
		expect(getLoginEmail(cookies, box)).toBeUndefined();
	});

	it('treats an expired value as missing', () => {
		vi.useFakeTimers();
		const { cookies } = jar();
		setLoginEmail(cookies, url, box, 'ada@example.com');
		vi.advanceTimersByTime(10 * 60 * 1000 + 1);
		expect(getLoginEmail(cookies, box)).toBeUndefined();
	});
});
