<script lang="ts">
	import { resolve } from '$app/paths';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { CreateTeamDialog } from '#lib/features/manage-team/index.ts';

	interface Team {
		id: string;
		name: string;
		isPersonal: boolean;
		role: 'owner' | 'member';
		memberCount: number;
	}

	let { teams }: { teams: Team[] } = $props();
</script>

<div class="max-w-5xl space-y-6">
	<PageHeader title="Teams">
		{#snippet actions()}<CreateTeamDialog />{/snippet}
	</PageHeader>
	{#if teams.every((team) => team.isPersonal)}
		<p class="mb-3 text-sm text-muted-foreground">
			Your personal team is just for you. To work with others, create a team and invite them.
		</p>
	{/if}
	{#if teams.length === 0}
		<EmptyState title="No teams" />
	{:else}
		<ul class="divide-y rounded-xl border bg-card">
			{#each teams as team (team.id)}
				<li data-testid="team">
					<a
						href={resolve('/teams/[team]', { team: team.id })}
						class="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-muted/50"
					>
						<span class="min-w-0 truncate text-sm font-medium">{team.name}</span>
						<span class="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
							{#if team.isPersonal}<ToneBadge tone="neutral">personal</ToneBadge>{/if}
							<ToneBadge tone={team.role === 'owner' ? 'status-done' : 'neutral'}
								>{team.role}</ToneBadge
							>
							{team.memberCount}
							{team.memberCount === 1 ? 'member' : 'members'}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>
