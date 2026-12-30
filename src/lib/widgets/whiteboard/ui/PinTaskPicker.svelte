<script lang="ts">
	import PinIcon from '@lucide/svelte/icons/pin';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import { Input } from '#lib/shared/ui/primitives/input/index.ts';
	import { searchTickets, type TicketHit } from '#lib/features/quick-jump/index.ts';

	const DEBOUNCE_MS = 150;

	interface Props {
		onpin: (id: string) => void;
		onclose?: () => void;
	}

	let { onpin, onclose }: Props = $props();

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !onclose) return;
		// Keep Escape from also closing the surrounding whiteboard dialog.
		event.stopPropagation();
		onclose();
	}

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

	function pin(id: string) {
		onpin(id);
		query = '';
		hits = [];
	}
</script>

<div class="flex min-h-0 w-full flex-col">
	<Input
		class="shrink-0"
		bind:value={query}
		oninput={search}
		placeholder="Search a task to add"
		aria-label="Search a task to add"
		{onkeydown}
		{@attach (el) => el.focus()}
	/>
	{#if hits.length > 0}
		<ul class="mt-2 max-h-60 min-h-0 overflow-y-auto overscroll-contain">
			{#each hits as hit (hit.id)}
				<li>
					<Button
						variant="ghost"
						size="sm"
						class="w-full justify-start gap-2 pointer-coarse:min-h-10"
						onclick={() => pin(hit.id)}
					>
						<PinIcon />
						<span class="font-mono text-xs text-muted-foreground">{hit.key}</span>
						<span class="truncate">{hit.title}</span>
						<span class="ml-auto truncate text-xs text-muted-foreground">{hit.teamSlug}</span>
					</Button>
				</li>
			{/each}
		</ul>
	{/if}
	{#if failed}<p role="status" class="mt-1 text-xs text-destructive">Search failed</p>{/if}
</div>
