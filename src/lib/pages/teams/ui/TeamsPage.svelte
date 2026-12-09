<script lang="ts">
	import PlusIcon from '@lucide/svelte/icons/plus';
	import { PageHeader } from '#lib/shared/ui/page-header/index.ts';
	import { CreateTeamDialog } from '#lib/features/manage-team/index.ts';
	import type { TeamSummary } from '../model/team-summary.ts';
	import PersonalTeamCard from './PersonalTeamCard.svelte';
	import TeamCard from './TeamCard.svelte';

	let { teams }: { teams: TeamSummary[] } = $props();
	const personal = $derived(teams.find((team) => team.isPersonal));
	const shared = $derived(teams.filter((team) => !team.isPersonal));
</script>

<div class="max-w-5xl space-y-6">
	<PageHeader title="Teams">
		{#snippet description()}Teams share projects and ticketing sync with the people you invite.{/snippet}
		{#snippet actions()}<CreateTeamDialog />{/snippet}
	</PageHeader>
	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		{#if personal}<PersonalTeamCard team={personal} />{/if}
		{#each shared as team (team.id)}
			<TeamCard {team} />
		{/each}
		<CreateTeamDialog>
			{#snippet trigger({ props })}
				<button
					{...props}
					class="flex min-h-24 items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground transition-colors outline-none hover:border-foreground/20 hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring"
				>
					<PlusIcon class="size-4" />Create a team
				</button>
			{/snippet}
		</CreateTeamDialog>
	</div>
</div>
