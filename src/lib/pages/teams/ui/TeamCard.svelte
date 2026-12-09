<script lang="ts">
	import FolderIcon from '@lucide/svelte/icons/folder';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import UsersIcon from '@lucide/svelte/icons/users';
	import { resolve } from '$app/paths';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import * as Card from '#lib/shared/ui/primitives/card/index.js';
	import type { TeamSummary } from '../model/team-summary.ts';

	let { team }: { team: TeamSummary } = $props();
</script>

<a
	href={resolve('/teams/[team]', { team: team.id })}
	data-testid="team"
	class="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
>
	<Card.Root class="h-full transition-colors hover:bg-muted/30 hover:ring-foreground/20">
		<Card.Content class="space-y-3">
			<div class="flex items-center gap-3">
				<span
					class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 font-semibold text-primary"
					>{team.name.charAt(0).toUpperCase()}</span
				>
				<span class="min-w-0 flex-1 truncate font-medium">{team.name}</span>
				<ToneBadge tone={team.role === 'owner' ? 'status-done' : 'neutral'}>{team.role}</ToneBadge>
			</div>
			<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
				<span class="flex items-center gap-1.5">
					<UsersIcon class="size-3.5" />
					{team.memberCount}
					{team.memberCount === 1 ? 'member' : 'members'}
				</span>
				<span class="flex items-center gap-1.5">
					<FolderIcon class="size-3.5" />
					{team.projectCount}
					{team.projectCount === 1 ? 'project' : 'projects'}
				</span>
				<span class="flex items-center gap-1.5">
					<RefreshCwIcon class="size-3.5" />
					{team.sync ?? 'No sync'}
				</span>
			</div>
		</Card.Content>
	</Card.Root>
</a>
