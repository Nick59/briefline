<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { RememberMe, AuthCard, SsoButton } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		next: string;
		oidc: string | null;
		notice: string | null;
		form?: { error?: string; email?: string; sent?: boolean; rememberMe?: boolean } | null;
	}

	let { next, notice, oidc, form }: Props = $props();
	let rememberMe = $state(untrack(() => form?.rememberMe ?? false));

	const NOTICES: Record<string, string> = {
		reset: 'Your password has changed. Sign in with the new one.',
		'invalid-link': 'That link is invalid or has expired.',
		'oidc-failed': 'Single sign-on did not work. Try again, or sign in with your password.'
	};
	const retry = $derived(
		resolve('/login') + (next === '/' ? '' : `?next=${encodeURIComponent(next)}`)
	);
</script>

{#if form?.sent}
	<AuthCard title="Check your inbox" description="We sent a link to {form.email}.">
		<p class="text-sm" role="status">
			Open it to finish creating your account. The link works once and expires in one hour.
		</p>
		{#snippet footer()}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
			<p><a class="underline" href={retry}>Use a different email</a></p>
		{/snippet}
	</AuthCard>
{:else}
	<AuthCard title="Continue to Briefline" description="Enter your email to sign in or sign up.">
		{#if notice && NOTICES[notice]}
			<p class="text-sm" role="status">{NOTICES[notice]}</p>
		{/if}
		<form method="POST" use:enhance class="grid gap-4">
			<input type="hidden" name="next" value={next} />
			<Field label="Email" for="email">
				<Input
					id="email"
					name="email"
					type="email"
					required
					autocomplete="email"
					value={form?.email ?? ''}
					aria-invalid={form?.error ? 'true' : undefined}
				/>
			</Field>
			<RememberMe bind:checked={rememberMe} />
			{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
			<Button type="submit">Continue</Button>
		</form>
		{#if oidc}<SsoButton name={oidc} {next} {rememberMe} />{/if}
	</AuthCard>
{/if}
