import { describe, expect, it } from 'vitest';
import { artifactSrcdoc } from './artifact-srcdoc.ts';

describe('artifactSrcdoc', () => {
	it('adds the policy first in an existing head and keeps the doctype', () => {
		const out = artifactSrcdoc(
			'<!doctype html><html><head><title>x</title></head><body>b</body></html>'
		);
		expect(out.startsWith('<!doctype html>')).toBe(true);
		expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('<title>'));
	});

	it('loads nothing from an arbitrary host', () => {
		const policy = artifactSrcdoc('').match(/content="([^"]+)"/)![1];
		expect(policy).toContain("default-src 'none'");
		expect(policy).not.toMatch(/https:(?!\/\/)|\*/);
	});

	it('refuses native form submissions', () => {
		const policy = artifactSrcdoc('').match(/content="([^"]+)"/)![1];
		expect(policy).toContain("form-action 'none'");
	});

	it('puts the policy before any script of the page', () => {
		const out = artifactSrcdoc('<html><script>steal()</script><head></head></html>');
		expect(out.startsWith('<!doctype html><meta http-equiv="Content-Security-Policy"')).toBe(true);
		expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('steal()'));
	});

	it('wraps a bare fragment in a document', () => {
		const out = artifactSrcdoc('<h1>hi</h1>');
		expect(out.startsWith('<!doctype html><meta')).toBe(true);
		expect(out.endsWith('<h1>hi</h1>')).toBe(true);
	});
});
