<script lang="ts">
	import { Section } from '#lib/shared/ui/section/index.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import type { Tone } from '#lib/shared/config/tokens/index.ts';

	export interface OperationInfo {
		name: string;
		method: string;
		path: string;
		summary: string;
		tag: string;
	}

	let { operations }: { operations: OperationInfo[] } = $props();

	const methodTone: Record<string, Tone> = {
		GET: 'success',
		POST: 'brand',
		PUT: 'warning',
		PATCH: 'warning',
		DELETE: 'danger'
	};
	const groups = $derived(Map.groupBy(operations, (op) => op.tag));
</script>

{#each [...groups] as [tag, ops] (tag)}
	<Section title={tag} count={ops.length}>
		<div class="divide-y rounded-xl border bg-card">
			{#each ops as op (op.name)}
				<div
					class="grid gap-1 p-3 lg:grid-cols-[4.5rem_minmax(0,22rem)_minmax(0,1fr)] lg:items-center lg:gap-4"
				>
					<ToneBadge tone={methodTone[op.method]} variant="outline" class="w-fit font-mono"
						>{op.method}</ToneBadge
					>
					<code class="truncate font-mono text-xs">{op.path}</code>
					<div class="min-w-0 text-sm">
						<span class="mr-2 font-mono text-xs text-brand">{op.name}</span>
						<span class="text-muted-foreground">{op.summary}</span>
					</div>
				</div>
			{/each}
		</div>
	</Section>
{/each}
