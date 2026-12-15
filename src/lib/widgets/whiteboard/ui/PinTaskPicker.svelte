<script lang="ts">
	import PinIcon from '@lucide/svelte/icons/pin';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { Input } from '#lib/shared/ui/primitives/input/index.ts';
	import { searchTickets, type TicketHit } from '#lib/features/quick-jump/index.ts';

	const DEBOUNCE_MS = 150;

	let { onpin }: { onpin: (key: string) => void } = $props();

	let query = $state('');
	let hits = $state<TicketHit[]>([]);
	let failed = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let controller: AbortController | undefined;

	async function run(text: string) {
		controller = new AbortController();
		try {
			hits = (await searchTickets(text, controller.signal)).filter((h) => h.kind === 'task');
			failed = false;
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) failed = true;
		}
	}

	function search() {
		clearTimeout(timer);
		controller?.abort();
		const text = query.trim();
		if (!text) {
			hits = [];
			return;
		}
		timer = setTimeout(() => void run(text), DEBOUNCE_MS);
	}

	function pin(key: string) {
		onpin(key);
		query = '';
		hits = [];
	}
</script>

<div class="relative w-64">
	<Input
		bind:value={query}
		oninput={search}
		placeholder="Pin a task: search by key or title"
		aria-label="Search a task to pin"
	/>
	{#if hits.length > 0}
		<ul
			class="absolute top-full right-0 z-20 mt-1 w-full rounded-md border bg-popover p-1 shadow-md"
		>
			{#each hits as hit (hit.key)}
				<li>
					<Button
						variant="ghost"
						size="sm"
						class="w-full justify-start gap-2"
						onclick={() => pin(hit.key)}
					>
						<PinIcon />
						<span class="font-mono text-xs text-muted-foreground">{hit.key}</span>
						<span class="truncate">{hit.title}</span>
					</Button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if failed}<p role="status" class="mt-1 text-xs text-destructive">Search failed</p>{/if}
</div>
