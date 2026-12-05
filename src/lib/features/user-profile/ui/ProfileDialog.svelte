<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';
	import type { CodingLevel, ProfileRole } from '#lib/shared/domain/constants.ts';
	import type { UserProfile } from '#lib/shared/domain/types.ts';
	import ProfileFields from './ProfileFields.svelte';

	interface Props {
		open: boolean;
		profile: UserProfile | null;
		onclose?: () => void;
	}

	let { open, profile, onclose }: Props = $props();

	let name = $state('');
	let role = $state<ProfileRole>('developer');
	let roleOther = $state('');
	let codingLevel = $state<CodingLevel>('intermediate');
	let language = $state('');
	let busy = $state(false);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			name = profile?.name ?? page.data.user?.name ?? '';
			role = profile?.role ?? 'developer';
			roleOther = profile?.roleOther ?? '';
			codingLevel = profile?.codingLevel ?? 'intermediate';
			language = profile?.language ?? '';
		});
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await runOperation(
			'update_user_profile',
			{
				name,
				role,
				codingLevel,
				...(role === 'other' && roleOther.trim() ? { roleOther } : {}),
				...(language.trim() ? { language } : {})
			},
			{ success: 'Profile saved' }
		);
		busy = false;
		if (outcome.ok) onclose?.();
	}
</script>

<Dialog.Root
	{open}
	onOpenChange={(value) => {
		if (!value) onclose?.();
	}}
>
	<Dialog.Content class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
		<form class="grid gap-4" onsubmit={submit}>
			<Dialog.Header class="pr-10">
				<Dialog.Title>Your profile</Dialog.Title>
				<Dialog.Description>
					Agents read this to adapt how they write to you: their tone and how technical their briefs
					are.
				</Dialog.Description>
			</Dialog.Header>
			<ProfileFields bind:name bind:role bind:roleOther bind:codingLevel />
			<Field
				label="Preferred language for briefs (optional)"
				for="profile-language"
				hint="Free text, for example English or French."
			>
				<Input id="profile-language" bind:value={language} maxlength={60} placeholder="English" />
			</Field>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => onclose?.()}>Cancel</Button>
				<Button type="submit" disabled={busy || !name.trim()}>Save profile</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
