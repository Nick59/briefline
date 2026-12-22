<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import type {
		TeamTicketing,
		TicketingConnection,
		TicketProviderInfo
	} from '#lib/shared/domain/types.ts';
	import { TeamTicketingCard } from '#lib/features/configure-ticketing/index.ts';
	import {
		InviteList,
		MemberList,
		postAction,
		RenameTeamForm
	} from '#lib/features/manage-team/index.ts';

	interface Props {
		team: { id: string; name: string; role: 'owner' | 'member' };
		members: { userId: string; name: string; role: 'owner' | 'member'; joinedAt: string }[];
		invites: {
			id: string;
			email: string;
			expiresAt: string;
			createdAt: string;
		}[];
		ticketing: TeamTicketing;
		providers: TicketProviderInfo[];
		connections: TicketingConnection[];
	}

	let { team, members, invites, ticketing, providers, connections }: Props = $props();
	const owner = $derived(team.role === 'owner');
</script>

<div class="max-w-5xl space-y-8">
	<div>
		<Button variant="link" class="px-0" href={resolve('/teams')}>All teams</Button>
		<PageHeader title={team.name} />
	</div>

	{#if owner}
		<Section title="Name">
			<div class="rounded-xl border bg-card p-5">
				{#key team.name}<RenameTeamForm name={team.name} />{/key}
			</div>
		</Section>
	{/if}

	<Section title="Members" count={members.length}>
		<MemberList {members} manage={owner} viewerName={page.data.user?.name ?? ''} />
	</Section>

	{#if owner}
		<InviteList {invites} />
	{/if}

	<TeamTicketingCard teamId={team.id} {owner} {ticketing} {providers} {connections} />

	<Section title="Danger zone">
		<div class="space-y-4 rounded-xl border border-danger/30 bg-card p-5">
			{#if owner}
				<div class="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
					<div>
						<p class="text-sm font-medium">Delete this team</p>
						<p class="text-sm text-muted-foreground">
							Move or delete its projects first. Members lose the team.
						</p>
					</div>
					<ConfirmAction
						title="Delete {team.name}?"
						description="The team and its membership are removed. This cannot be undone."
						onconfirm={() => postAction('delete', {}, 'Team deleted')}
					>
						{#snippet trigger({ props })}
							<Button {...props} variant="outline" size="sm">Delete team</Button>
						{/snippet}
					</ConfirmAction>
				</div>
			{:else}
				<div class="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
					<div>
						<p class="text-sm font-medium">Leave this team</p>
						<p class="text-sm text-muted-foreground">You lose access to its projects.</p>
					</div>
					<ConfirmAction
						title="Leave {team.name}?"
						description="You need a new invite to come back."
						confirmLabel="Leave"
						onconfirm={() => postAction('leave', {}, 'You left the team')}
					>
						{#snippet trigger({ props })}
							<Button {...props} variant="outline" size="sm">Leave team</Button>
						{/snippet}
					</ConfirmAction>
				</div>
			{/if}
		</div>
	</Section>
</div>
