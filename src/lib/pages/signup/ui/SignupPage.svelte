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
		form?: { error?: string; name?: string; email?: string } | null;
	}

	let { next, oidc, form }: Props = $props();
	const login = $derived(
		resolve('/login') + (next === '/' ? '' : `?next=${encodeURIComponent(next)}`)
	);
</script>

<AuthCard title="Create your account" description="We email you a link to confirm your address.">
	<form method="POST" use:enhance class="grid gap-4">
		<input type="hidden" name="next" value={next} />
		<Field label="Name" for="name" hint="Shown on what you change. No colons.">
			<Input
				id="name"
				name="name"
				required
				maxlength={60}
				autocomplete="name"
				value={form?.name ?? ''}
			/>
		</Field>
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
		<Button type="submit">Sign up</Button>
	</form>
	{#if oidc}<SsoButton name={oidc} {next} />{/if}
	{#snippet footer()}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
		<p>Already registered? <a class="underline" href={login}>Sign in</a></p>
	{/snippet}
</AuthCard>
