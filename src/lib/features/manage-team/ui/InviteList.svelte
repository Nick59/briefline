<script lang="ts">
	import CopyIcon from '@lucide/svelte/icons/copy';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { postAction } from '../model/post-action.ts';

	interface Invite {
		id: string;
		expiresAt: string;
		maxUses: number | null;
		uses: number;
		createdAt: string;
	}

	let { invites }: { invites: Invite[] } = $props();

	let maxUses = $state('');
	let busy = $state(false);
	// The server keeps only a hash, so the link exists on this page until it is left.
	let link = $state<string | null>(null);

	async function create(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		const outcome = await postAction('invite', { maxUses });
		busy = false;
		if (outcome.ok) {
			link = String(outcome.data.link);
			maxUses = '';
		}
	}

	async function copy() {
		await navigator.clipboard.writeText(link ?? '');
		toast.success('Link copied');
	}
</script>

<div class="space-y-4">
	<form class="flex flex-wrap items-end gap-3" onsubmit={create}>
		<Field
			label="Limit uses (optional)"
			for="invite-max"
			hint="Anyone with the link can join. It expires after 7 days."
		>
			<Input id="invite-max" type="number" min="1" max="1000" bind:value={maxUses} />
		</Field>
		<Button type="submit" variant="outline" disabled={busy}>Create invite link</Button>
	</form>

	{#if link}
		<div class="space-y-1.5 rounded-lg border bg-muted/40 p-3" role="status">
			<p class="text-xs font-medium">
				Send this link to the person you invite. Copy it now: it is not shown again.
			</p>
			<div class="flex gap-2">
				<Input readonly value={link} aria-label="Invite link" data-testid="invite-link" />
				<Button type="button" variant="outline" size="icon" aria-label="Copy link" onclick={copy}
					><CopyIcon /></Button
				>
			</div>
		</div>
	{/if}

	{#if invites.length === 0}
		<EmptyState title="No active invite links" />
	{:else}
		<ul class="divide-y rounded-xl border bg-card">
			{#each invites as invite (invite.id)}
				<li class="flex items-center justify-between gap-3 p-3" data-testid="invite">
					<p class="text-sm">
						Created <RelativeTime value={invite.createdAt} />, expires
						<RelativeTime value={invite.expiresAt} />
						<span class="text-muted-foreground">
							· {invite.uses}{invite.maxUses ? ` of ${invite.maxUses}` : ''} used</span
						>
					</p>
					<ConfirmAction
						title="Revoke this link?"
						description="It stops working right away. People who already joined stay."
						confirmLabel="Revoke"
						onconfirm={() => postAction('revoke', { invite: invite.id }, 'Link revoked')}
					>
						{#snippet trigger({ props })}
							<Button {...props} variant="outline" size="sm">Revoke</Button>
						{/snippet}
					</ConfirmAction>
				</li>
			{/each}
		</ul>
	{/if}
</div>
