<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { EmptyState } from '#lib/shared/ui/empty-state/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { Section } from '#lib/shared/ui/section/index.ts';

	interface Grant {
		grantId: string;
		clientName: string;
		since: string;
		lastRefreshed: string;
	}

	let { grants }: { grants: Grant[] } = $props();

	async function revoke(grantId: string) {
		const body = new FormData();
		body.set('grant', grantId);
		await fetch('?/revoke', { method: 'POST', body });
		await invalidateAll();
	}
</script>

<Section title="Connected apps" count={grants.length}>
	{#if grants.length === 0}
		<EmptyState
			title="No connected apps"
			description="Agents and tools you approve with OAuth appear here."
		/>
	{:else}
		<ul class="divide-y rounded-xl border bg-card">
			{#each grants as grant (grant.grantId)}
				<li class="flex items-center justify-between gap-3 p-3" data-testid="grant">
					<div class="min-w-0 text-sm">
						<p class="truncate font-medium">{grant.clientName}</p>
						<p class="text-xs text-muted-foreground">
							Connected <RelativeTime value={grant.since} />, last refreshed
							<RelativeTime value={grant.lastRefreshed} />
						</p>
					</div>
					<ConfirmAction
						title="Revoke {grant.clientName}?"
						description="It loses access right away and must ask you again to reconnect."
						confirmLabel="Revoke"
						onconfirm={() => revoke(grant.grantId)}
					>
						{#snippet trigger({ props })}
							<Button {...props} variant="outline" size="sm">Revoke</Button>
						{/snippet}
					</ConfirmAction>
				</li>
			{/each}
		</ul>
	{/if}
</Section>
