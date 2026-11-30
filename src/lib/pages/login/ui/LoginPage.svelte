<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { AuthCard, SsoButton } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		next: string;
		oidc: string | null;
		notice: string | null;
		form?: { error?: string; code?: string; email?: string; resent?: boolean } | null;
	}

	let { next, notice, oidc, form }: Props = $props();

	const NOTICES: Record<string, string> = {
		'check-email': 'Check your inbox: we sent you a link to confirm your email address.',
		verified: 'Your email address is confirmed. You can sign in now.',
		reset: 'Your password has changed. Sign in with the new one.',
		'invalid-link': 'That link is invalid or has expired.',
		'oidc-failed': 'Single sign-on did not work. Try again, or sign in with your password.'
	};
	const signup = $derived(
		resolve('/signup') + (next === '/' ? '' : `?next=${encodeURIComponent(next)}`)
	);
</script>

<AuthCard title="Sign in">
	{#if notice && NOTICES[notice]}
		<p class="text-sm" role="status">{NOTICES[notice]}</p>
	{/if}
	<form method="POST" action="?/login" use:enhance class="grid gap-4">
		<input type="hidden" name="next" value={next} />
		<Field label="Email" for="email">
			<Input
				id="email"
				name="email"
				type="email"
				required
				autocomplete="email"
				value={form?.email ?? ''}
			/>
		</Field>
		<Field label="Password" for="password">
			<Input
				id="password"
				name="password"
				type="password"
				required
				autocomplete="current-password"
				aria-invalid={form?.error ? 'true' : undefined}
			/>
		</Field>
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit">Sign in</Button>
		{#if form?.code === 'email_not_verified'}
			<Button type="submit" formaction="?/resend" variant="outline">Resend the email</Button>
		{/if}
		{#if form?.resent}
			<p class="text-sm" role="status">If the account needs it, a new link is on its way.</p>
		{/if}
	</form>
	{#if oidc}<SsoButton name={oidc} {next} />{/if}
	{#snippet footer()}
		<p>
			<a class="underline" href={resolve('/forgot-password')}>Forgot your password?</a>
		</p>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
		<p>No account yet? <a class="underline" href={signup}>Sign up</a></p>
	{/snippet}
</AuthCard>
