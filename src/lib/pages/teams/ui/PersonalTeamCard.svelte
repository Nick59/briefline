<script lang="ts">
	import FolderIcon from '@lucide/svelte/icons/folder';
	import LockIcon from '@lucide/svelte/icons/lock';
	import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
	import { resolve } from '$app/paths';
	import * as Card from '#lib/shared/ui/primitives/card/index.js';
	import type { TeamSummary } from '../model/team-summary.ts';

	let { team }: { team: TeamSummary } = $props();
</script>

<Card.Root
	data-testid="team"
	class="cursor-default border border-dashed opacity-60 ring-0"
	title="Your personal team is private: it cannot be opened or shared"
>
	<Card.Content class="space-y-3">
		<div class="flex items-center gap-3">
			<span
				class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
				><LockIcon class="size-4" /></span
			>
			<div class="min-w-0 flex-1">
				<p class="truncate font-medium">Personal</p>
				<p class="text-xs text-muted-foreground">Only you · private</p>
			</div>
		</div>
		<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
			<span class="flex items-center gap-1.5">
				<FolderIcon class="size-3.5" />
				{team.projectCount}
				{team.projectCount === 1 ? 'project' : 'projects'}
			</span>
			<span class="flex items-center gap-1.5">
				<RefreshCwIcon class="size-3.5" />
				{team.sync ?? 'No sync'}
				<a
					href={resolve('/settings/ticketing')}
					class="text-foreground underline underline-offset-2 hover:text-primary">Sync settings</a
				>
			</span>
		</div>
	</Card.Content>
</Card.Root>
