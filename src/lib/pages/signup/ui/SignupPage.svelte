<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { LOGIN_EMAIL_STORAGE_KEY } from '#lib/shared/lib/login-email.ts';
	import { writeStored } from '#lib/shared/lib/local-storage.ts';
	import { untrack } from 'svelte';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { PasswordInput } from '#lib/shared/ui/password-input/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { RememberMe, AuthCard } from '#lib/shared/ui/auth-card/index.ts';
	import { PasswordStrength } from '#lib/shared/ui/password-strength/index.ts';

	interface Props {
		email: string;
		form?: { error?: string; rememberMe?: boolean } | null;
	}

	let { email, form }: Props = $props();
	let rememberMe = $state(untrack(() => form?.rememberMe ?? false));

	let password = $state('');
	let acceptable = $state(false);
	const completeSignup: SubmitFunction =
		() =>
		async ({ result, update }) => {
			if (result.type === 'redirect' && result.location.startsWith('/welcome?')) {
				writeStored(LOGIN_EMAIL_STORAGE_KEY, email);
			}
			await update();
		};
</script>

<AuthCard
	title="Create your account"
	description="Choose a password. You will set up your profile next."
>
	<form method="POST" use:enhance={completeSignup} class="grid gap-4">
		<Field label="Email" for="email">
			<Input id="email" name="email" type="email" value={email} autocomplete="username" readonly />
		</Field>
		<Field label="Password" for="password" hint="At least 10 characters.">
			<PasswordInput
				id="password"
				name="password"
				bind:value={password}
				required
				minlength={10}
				maxlength={200}
				autocomplete="new-password"
				aria-invalid={form?.error ? 'true' : undefined}
			/>
		</Field>
		<PasswordStrength {password} userInputs={[email]} bind:acceptable />
		<RememberMe bind:checked={rememberMe} />
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit" disabled={!acceptable}>Create account</Button>
	</form>
</AuthCard>
