<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';

	let { form }: { form?: { error?: string; sent?: boolean } | null } = $props();
</script>

<AuthCard title="Reset your password" description="We email you a link to choose a new one.">
	{#if form?.sent}
		<p class="text-sm" role="status">
			If an account uses that address, a reset link is on its way. It works for one hour.
		</p>
	{:else}
		<form method="POST" use:enhance class="grid gap-4">
			<Field label="Email" for="email">
				<Input id="email" name="email" type="email" required autocomplete="email" />
			</Field>
			{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
			<Button type="submit">Send the link</Button>
		</form>
	{/if}
	{#snippet footer()}
		<p><a class="underline" href={resolve('/login')}>Back to sign in</a></p>
	{/snippet}
</AuthCard>
