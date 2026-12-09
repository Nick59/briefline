<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';
	import {
		CreateTeamDialog,
		InviteList,
		MemberList,
		postAction,
		RenameTeamForm
	} from '#lib/features/manage-team/index.ts';

	interface Props {
		team: { name: string; isPersonal: boolean; role: 'owner' | 'member' };
		members: { userId: string; name: string; role: 'owner' | 'member'; joinedAt: string }[];
		invites: {
			id: string;
			email: string;
			expiresAt: string;
			createdAt: string;
		}[];
	}

	let { team, members, invites }: Props = $props();
	const owner = $derived(team.role === 'owner');
	const shared = $derived(!team.isPersonal);
</script>

<div class="max-w-5xl space-y-8">
	<div>
		<Button variant="link" class="px-0" href={resolve('/teams')}>All teams</Button>
		<PageHeader title={team.name} />
	</div>

	{#if team.isPersonal}
		<div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-5">
			<p class="text-sm text-muted-foreground" data-testid="personal-note">
				This team is just for you. To work with others, create a team and invite them.
			</p>
			<CreateTeamDialog />
		</div>
	{/if}

	{#if owner && shared}
		<Section title="Name">
			<div class="rounded-xl border bg-card p-5">
				{#key team.name}<RenameTeamForm name={team.name} />{/key}
			</div>
		</Section>
	{/if}

	<Section title="Members" count={members.length}>
		<MemberList {members} manage={owner && shared} viewerName={page.data.user?.name ?? ''} />
	</Section>

	{#if owner && shared}
		<Section title="Invite people">
			<div class="rounded-xl border bg-card p-5"><InviteList {invites} /></div>
		</Section>
	{/if}

	{#if shared}
		<Section title="Danger zone">
			<div class="space-y-4 rounded-xl border border-danger/30 bg-card p-5">
				{#if owner}
					<div class="flex items-center justify-between gap-4">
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
					<div class="flex items-center justify-between gap-4">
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
	{/if}
</div>
