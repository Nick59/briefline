<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';

	interface Props {
		next: string;
		form?: { error?: string; name?: string } | null;
	}

	let { next, form }: Props = $props();

	let name = $state(untrack(() => form?.name ?? ''));
</script>

<AuthCard
	class="max-w-lg"
	title="Create your team"
	description="Projects live in a team. Name yours; you can invite people right after."
>
	<form method="POST" use:enhance class="grid gap-4">
		<input type="hidden" name="next" value={next} />
		<Field label="Team name" for="team-name">
			<Input
				id="team-name"
				name="name"
				bind:value={name}
				required
				maxlength={60}
				placeholder="Acme"
			/>
		</Field>
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit" disabled={!name.trim()}>Create team</Button>
	</form>
</AuthCard>
