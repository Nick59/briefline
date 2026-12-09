<script lang="ts">
	import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
	import MailIcon from '@lucide/svelte/icons/mail';
	import SendIcon from '@lucide/svelte/icons/send';
	import { Badge } from '#lib/shared/ui/primitives/badge/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import * as Card from '#lib/shared/ui/primitives/card/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Separator } from '#lib/shared/ui/primitives/separator/index.js';
	import { postAction } from '../model/post-action.ts';
	import InviteRow from './InviteRow.svelte';

	interface Invite {
		id: string;
		email: string;
		expiresAt: string;
		createdAt: string;
	}

	let { invites }: { invites: Invite[] } = $props();

	let email = $state('');
	let busy = $state(false);

	async function send(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await postAction('invite', { email }, `Invite sent to ${email}`);
		busy = false;
		if (outcome.ok) email = '';
	}
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>Invite people</Card.Title>
		<Card.Description>
			They receive a one-use link by email. It expires after 7 days.
		</Card.Description>
	</Card.Header>
	<Card.Content class="space-y-4">
		<form class="flex flex-col gap-2 sm:flex-row" onsubmit={send}>
			<div class="relative flex-1">
				<MailIcon
					class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
				/>
				<Input
					type="email"
					required
					class="pl-9"
					placeholder="name@example.com"
					aria-label="Email address"
					bind:value={email}
				/>
			</div>
			<Button type="submit" disabled={busy}>
				{#if busy}<LoaderCircleIcon class="animate-spin" />{:else}<SendIcon />{/if}
				Send invite
			</Button>
		</form>
		<Separator />
		<div class="flex items-center gap-2">
			<h3 class="text-sm font-medium">Pending</h3>
			{#if invites.length > 0}<Badge variant="secondary">{invites.length}</Badge>{/if}
		</div>
		{#if invites.length === 0}
			<p class="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
				<MailIcon class="size-4" /> No pending invites
			</p>
		{:else}
			<ul class="space-y-1">
				{#each invites as invite (invite.id)}
					<InviteRow {invite} />
				{/each}
			</ul>
		{/if}
	</Card.Content>
</Card.Root>
