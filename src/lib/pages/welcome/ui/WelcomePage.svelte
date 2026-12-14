<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';
	import { ProfileFields } from '#lib/features/user-profile/index.ts';
	import type { CodingLevel, ProfileRole } from '#lib/shared/domain/constants.ts';

	interface Props {
		next: string;
		name: string;
		form?: { error?: string } | null;
	}

	let { next, name: initialName, form }: Props = $props();

	let name = $state(untrack(() => initialName));
	let role = $state<ProfileRole>('developer');
	let roleOther = $state('');
	let codingLevel = $state<CodingLevel>('intermediate');
</script>

<AuthCard
	class="max-w-lg"
	title="Welcome to Briefline"
	description="Agents read this to adapt how they write to you: their tone and how technical their briefs are."
>
	<form method="POST" use:enhance class="grid gap-4">
		<input type="hidden" name="next" value={next} />
		<ProfileFields bind:name bind:role bind:roleOther bind:codingLevel />
		{#if form?.error}<p class="text-sm text-danger" role="alert">{form.error}</p>{/if}
		<Button type="submit" disabled={!name.trim()}>Continue</Button>
	</form>
</AuthCard>
