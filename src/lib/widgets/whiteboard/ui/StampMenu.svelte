<script lang="ts">
	import StampIcon from '@lucide/svelte/icons/stamp';
	import type { StampSpec } from '../model/nodes.ts';
	import StampPill from './StampPill.svelte';
	import StampPopover from './StampPopover.svelte';
	import ToolbarButton from './ToolbarButton.svelte';

	interface Props {
		stamps: StampSpec[];
		onstamp: (stamp: StampSpec) => void;
	}

	let { stamps, onstamp }: Props = $props();
</script>

<StampPopover
	submitLabel="Place"
	contentProps={{ side: 'left', align: 'center' }}
	onsubmit={onstamp}
>
	{#snippet trigger({ props })}
		<ToolbarButton {...props} label="Stamp" icon={StampIcon} />
	{/snippet}
	{#snippet footer({ close })}
		{#if stamps.length > 0}
			<section aria-label="Recent stamps" class="space-y-1.5">
				<h3 class="text-xs font-medium text-muted-foreground">Recent</h3>
				<ul class="flex flex-wrap gap-1.5">
					{#each stamps as stamp (`${stamp.color}:${stamp.label}`)}
						<li class="max-w-full">
							<button
								type="button"
								class="max-w-full rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
								aria-label="Place the {stamp.label} stamp"
								onclick={() => {
									onstamp(stamp);
									close();
								}}
							>
								<StampPill label={stamp.label} color={stamp.color} />
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/snippet}
</StampPopover>
