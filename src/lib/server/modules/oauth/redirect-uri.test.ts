import { describe, expect, it } from 'vitest';
import { redirectUriMatches, redirectUriProblem } from './redirect-uri.ts';

describe('redirectUriProblem', () => {
	it.each([
		'https://x.test/cb',
		'http://127.0.0.1:5000/cb',
		'http://localhost/cb',
		'http://[::1]:1/cb'
	])('allows %s', (uri) => expect(redirectUriProblem(uri)).toBeNull());

	it.each([
		'myapp://cb',
		'http://example.com/cb',
		'https://x.test/cb#frag',
		'https://x.test/cb#',
		'https://user:pw@x.test/cb',
		'https://*.x.test/cb',
		'/relative',
		'not a url',
		`https://x.test/${'a'.repeat(2000)}`
	])('rejects %s', (uri) => expect(redirectUriProblem(uri)).not.toBeNull());
});

describe('redirectUriMatches', () => {
	it('needs an exact match for https', () => {
		const registered = ['https://x.test/cb'];
		expect(redirectUriMatches(registered, 'https://x.test/cb')).toBe(true);
		expect(redirectUriMatches(registered, 'https://x.test/cb/')).toBe(false);
		expect(redirectUriMatches(registered, 'https://x.test/cb?a=1')).toBe(false);
		expect(redirectUriMatches(registered, 'https://x.test:8443/cb')).toBe(false);
		expect(redirectUriMatches(registered, 'https://evil.test/cb')).toBe(false);
	});

	it('ignores the port of a loopback http URI but nothing else', () => {
		const registered = ['http://127.0.0.1:5000/cb'];
		expect(redirectUriMatches(registered, 'http://127.0.0.1:6123/cb')).toBe(true);
		expect(redirectUriMatches(registered, 'http://127.0.0.1/cb')).toBe(true);
		expect(redirectUriMatches(registered, 'http://127.0.0.1:5000/other')).toBe(false);
		expect(redirectUriMatches(registered, 'http://localhost:5000/cb')).toBe(false);
		expect(redirectUriMatches(registered, 'https://127.0.0.1:5000/cb')).toBe(false);
	});

	it('refuses a requested URI that could not be registered', () => {
		expect(redirectUriMatches(['myapp://cb'], 'myapp://cb')).toBe(false);
		expect(redirectUriMatches(['https://x.test/cb'], 'https://x.test/cb#a')).toBe(false);
	});
});
