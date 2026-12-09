<script lang="ts">
	import { resolve } from '$app/paths';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { CreateTeamDialog } from '#lib/features/manage-team/index.ts';

	interface Team {
		id: string;
		name: string;
		role: 'owner' | 'member';
		memberCount: number;
		isPersonal: boolean;
	}

	let { teams }: { teams: Team[] } = $props();
	const hasSharedTeam = $derived(teams.some((team) => !team.isPersonal));
</script>

<div class="max-w-5xl space-y-6">
	<PageHeader title="Teams">
		{#snippet actions()}<CreateTeamDialog />{/snippet}
	</PageHeader>
	{#if teams.length === 0}
		<EmptyState title="No teams" />
	{:else}
		<ul class="divide-y rounded-xl border bg-card">
			{#each teams as team (team.id)}
				<li data-testid="team">
					{#if team.isPersonal}
						<div
							class="flex cursor-default items-center justify-between gap-3 p-3 opacity-60"
							aria-disabled="true"
							title="Your personal team is private: it cannot be opened or shared"
						>
							<div class="min-w-0">
								<p class="text-sm font-medium">Personal</p>
								<p class="text-xs text-muted-foreground">Only you</p>
							</div>
							<ToneBadge tone="neutral">private</ToneBadge>
						</div>
					{:else}
						<a
							href={resolve('/teams/[team]', { team: team.id })}
							class="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-muted/50"
						>
							<span class="min-w-0 truncate text-sm font-medium">{team.name}</span>
							<span class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
								<ToneBadge tone={team.role === 'owner' ? 'status-done' : 'neutral'}
									>{team.role}</ToneBadge
								>
								{team.memberCount}
								{team.memberCount === 1 ? 'member' : 'members'}
							</span>
						</a>
					{/if}
				</li>
			{/each}
		</ul>
		{#if !hasSharedTeam}
			<EmptyState title="No shared teams yet" />
		{/if}
	{/if}
</div>
