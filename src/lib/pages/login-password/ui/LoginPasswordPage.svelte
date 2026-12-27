<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { PasswordInput } from '#lib/shared/ui/password-input/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { RememberMe, AuthCard, SsoButton } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		email: string;
		next: string;
		oidc: string | null;
		rememberMe: boolean;
		form?: { error?: string; rememberMe?: boolean } | null;
	}

	let { email, next, oidc, rememberMe: initialRememberMe, form }: Props = $props();
	let rememberMe = $state(untrack(() => form?.rememberMe ?? initialRememberMe));
	const change = $derived(
		resolve('/login') + (next === '/' ? '' : `?next=${encodeURIComponent(next)}`)
	);
</script>

<AuthCard title="Sign in">
	<form method="POST" use:enhance class="grid gap-4">
		<input type="hidden" name="next" value={next} />
		<Field label="Email" for="email">
			<Input id="email" name="email" type="email" value={email} autocomplete="username" readonly />
		</Field>
		<Field label="Password" for="password">
			<PasswordInput
				id="password"
				name="password"
				required
				autocomplete="current-password"
				aria-invalid={form?.error ? 'true' : undefined}
			/>
		</Field>
		<RememberMe bind:checked={rememberMe} />
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit">Sign in</Button>
	</form>
	{#if oidc}<SsoButton name={oidc} {next} {rememberMe} />{/if}
	{#snippet footer()}
		<p><a class="underline" href={resolve('/forgot-password')}>Forgot your password?</a></p>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
		<p><a class="underline" href={change}>Change account</a></p>
	{/snippet}
</AuthCard>
