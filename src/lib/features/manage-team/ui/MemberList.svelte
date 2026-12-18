<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { postAction } from '../model/post-action.ts';

	interface Member {
		userId: string;
		name: string;
		role: 'owner' | 'member';
	}

	interface Props {
		members: Member[];
		/** The viewer owns a team that can have other members. */
		manage: boolean;
		viewerName: string;
	}

	let { members, manage, viewerName }: Props = $props();
</script>

<ul class="divide-y rounded-xl border bg-card">
	{#each members as member (member.userId)}
		<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="member">
			<div class="flex min-w-0 items-center gap-2 text-sm">
				<span class="font-medium wrap-anywhere">{member.name}</span>
				{#if member.name === viewerName}<span class="text-xs text-muted-foreground">you</span>{/if}
				<ToneBadge tone={member.role === 'owner' ? 'status-done' : 'neutral'}
					>{member.role}</ToneBadge
				>
			</div>
			{#if manage && member.role !== 'owner'}
				<div class="flex flex-wrap gap-2">
					<ConfirmAction
						title="Make {member.name} the owner?"
						description="You become a member and lose the owner rights: inviting, removing people, renaming and deleting."
						confirmLabel="Transfer"
						onconfirm={() =>
							postAction('transfer', { user: member.userId }, 'Ownership transferred')}
					>
						{#snippet trigger({ props })}
							<Button {...props} variant="outline" size="sm">Make owner</Button>
						{/snippet}
					</ConfirmAction>
					<ConfirmAction
						title="Remove {member.name}?"
						description="They lose access to every project of this team right away."
						confirmLabel="Remove"
						onconfirm={() => postAction('remove', { user: member.userId }, 'Member removed')}
					>
						{#snippet trigger({ props })}
							<Button {...props} variant="outline" size="sm">Remove</Button>
						{/snippet}
					</ConfirmAction>
				</div>
			{/if}
		</li>
	{/each}
</ul>
