<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { postAction } from '../model/post-action.ts';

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

<div class="space-y-4">
	<form class="flex flex-wrap items-end gap-3" onsubmit={send}>
		<Field
			label="Email"
			for="invite-email"
			hint="They get a one-use link that expires after 7 days."
		>
			<Input id="invite-email" type="email" required bind:value={email} />
		</Field>
		<Button type="submit" variant="outline" disabled={busy}>Send invite</Button>
	</form>

	<h3 class="text-sm font-medium">Pending invites</h3>
	{#if invites.length === 0}
		<EmptyState title="No pending invites" />
	{:else}
		<ul class="divide-y rounded-xl border bg-card">
			{#each invites as invite (invite.id)}
				<li class="flex items-center justify-between gap-3 p-3" data-testid="invite">
					<div class="min-w-0">
						<p class="truncate text-sm font-medium">{invite.email}</p>
						<p class="text-xs text-muted-foreground">
							Sent <RelativeTime value={invite.createdAt} />, expires
							<RelativeTime value={invite.expiresAt} />
						</p>
					</div>
					<div class="flex gap-2">
						<Button
							variant="outline"
							size="sm"
							onclick={() => postAction('resend', { invite: invite.id }, 'Invite resent')}
							>Resend</Button
						>
						<ConfirmAction
							title="Cancel this invite?"
							description="The link stops working right away."
							confirmLabel="Cancel invite"
							onconfirm={() => postAction('revoke', { invite: invite.id }, 'Invite cancelled')}
						>
							{#snippet trigger({ props })}
								<Button {...props} variant="outline" size="sm">Cancel</Button>
							{/snippet}
						</ConfirmAction>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
