<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';
	import { PasswordStrength } from '#lib/shared/ui/password-strength/index.ts';

	let { form }: { form?: { error?: string } | null } = $props();

	let password = $state('');
	let acceptable = $state(false);
</script>

<AuthCard title="Choose a new password" description="You will be signed out everywhere else.">
	<form method="POST" use:enhance class="grid gap-4">
		<Field label="New password" for="password" hint="At least 10 characters.">
			<Input
				id="password"
				name="password"
				type="password"
				bind:value={password}
				required
				minlength={10}
				maxlength={200}
				autocomplete="new-password"
				aria-invalid={form?.error ? 'true' : undefined}
			/>
		</Field>
		<PasswordStrength {password} bind:acceptable />
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit" disabled={!acceptable}>Change password</Button>
	</form>
</AuthCard>
