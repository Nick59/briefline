<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { LOGIN_EMAIL_STORAGE_KEY } from '#lib/shared/lib/login-email.ts';
	import { readStored, removeStored } from '#lib/shared/lib/local-storage.ts';
	import { AuthCard, SsoButton } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		next: string;
		oidc: string | null;
		notice: string | null;
		form?: { error?: string; email?: string; sent?: boolean } | null;
	}

	let { next, notice, oidc, form }: Props = $props();
	let resumeForm = $state<HTMLFormElement>();

	onMount(() => {
		if (!notice && !form && readStored(LOGIN_EMAIL_STORAGE_KEY)) resumeForm?.requestSubmit();
	});

	const resume: SubmitFunction = ({ formData, cancel }) => {
		const email = readStored(LOGIN_EMAIL_STORAGE_KEY);
		if (!email) return cancel();
		formData.set('email', email);
		return async ({ result, update }) => {
			if (result.type === 'redirect') await update();
			const stale =
				(result.type === 'success' && result.data?.stale === true) ||
				(result.type === 'failure' && result.status === 400);
			if (stale && readStored(LOGIN_EMAIL_STORAGE_KEY) === email) {
				removeStored(LOGIN_EMAIL_STORAGE_KEY);
			}
		};
	};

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
			<p>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
				<a class="underline" href={retry} onclick={() => removeStored(LOGIN_EMAIL_STORAGE_KEY)}
					>Use a different email</a
				>
			</p>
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
			{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
			<Button type="submit">Continue</Button>
		</form>
		<form method="POST" hidden bind:this={resumeForm} use:enhance={resume}>
			<input type="hidden" name="next" value={next} />
			<input type="hidden" name="intent" value="resume" />
		</form>
		{#if oidc}<SsoButton name={oidc} {next} rememberMe={false} />{/if}
	</AuthCard>
{/if}
