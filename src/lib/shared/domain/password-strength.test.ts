import { describe, expect, it } from 'vitest';
import { passwordStrength, weakPasswordReason } from './password-strength.ts';

describe('weakPasswordReason', () => {
	it('rejects a common password and says why', async () => {
		expect(await weakPasswordReason('password1234')).toContain('too easy to guess');
	});

	it('rejects a password built from the email', async () => {
		expect(await weakPasswordReason('ada@example.com1', ['ada@example.com'])).not.toBeNull();
	});

	it('accepts a long unrelated passphrase', async () => {
		expect(await weakPasswordReason('Wombat-Cobalt-Spindle-71')).toBeNull();
	});

	it('scores a weak password below a strong one', async () => {
		const weak = await passwordStrength('password1234');
		const strong = await passwordStrength('Wombat-Cobalt-Spindle-71');
		expect(weak.score).toBeLessThan(strong.score);
	});
});
