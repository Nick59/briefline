<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		email: string;
		form?: { error?: string; name?: string } | null;
	}

	let { email, form }: Props = $props();
</script>

<AuthCard title="Create your account" description="Choose a name and a password.">
	<form method="POST" use:enhance class="grid gap-4">
		<Field label="Email" for="email">
			<Input id="email" type="email" value={email} readonly />
		</Field>
		<Field label="Name" for="name">
			<Input
				id="name"
				name="name"
				required
				maxlength={60}
				autocomplete="name"
				value={form?.name ?? ''}
			/>
		</Field>
		<Field label="Password" for="password" hint="At least 10 characters.">
			<Input
				id="password"
				name="password"
				type="password"
				required
				minlength={10}
				maxlength={200}
				autocomplete="new-password"
				aria-invalid={form?.error ? 'true' : undefined}
			/>
		</Field>
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit">Create account</Button>
	</form>
</AuthCard>
