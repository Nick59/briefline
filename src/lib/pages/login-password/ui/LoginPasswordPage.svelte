<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { PasswordInput } from '#lib/shared/ui/password-input/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { AuthCard, SsoButton } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		email: string;
		next: string;
		oidc: string | null;
		form?: { error?: string } | null;
	}

	let { email, next, oidc, form }: Props = $props();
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
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit">Sign in</Button>
	</form>
	{#if oidc}<SsoButton name={oidc} {next} />{/if}
	{#snippet footer()}
		<p><a class="underline" href={resolve('/forgot-password')}>Forgot your password?</a></p>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
		<p><a class="underline" href={change}>Change account</a></p>
	{/snippet}
</AuthCard>
