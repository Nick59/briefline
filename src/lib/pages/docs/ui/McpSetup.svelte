<script lang="ts">
	import { onMount } from 'svelte';
	import * as Tabs from '#lib/shared/ui/primitives/tabs/index.js';
	import { MarkdownViewer } from '#lib/shared/ui/markdown/index.ts';
	import { connectGuides, connectIntro, type AgentId } from '../model/docs-text.ts';

	let { origin }: { origin: string } = $props();

	const AGENTS: AgentId[] = ['claude-code', 'codex', 'cursor', 'gemini-cli', 'other'];
	const tabs: { id: AgentId; label: string }[] = [
		{ id: 'claude-code', label: 'Claude Code' },
		{ id: 'codex', label: 'Codex' },
		{ id: 'cursor', label: 'Cursor' },
		{ id: 'gemini-cli', label: 'Gemini CLI' },
		{ id: 'other', label: 'Other MCP client' }
	];
	const TAB_KEY = 'docs-agent-tab';

	let agent = $state<AgentId>('claude-code');
	onMount(() => {
		try {
			const saved = localStorage.getItem(TAB_KEY);
			if (AGENTS.includes(saved as AgentId)) agent = saved as AgentId;
		} catch {
			/* The choice only lasts for this page load. */
		}
	});
	const chooseAgent = (value: string) => {
		agent = value as AgentId;
		try {
			localStorage.setItem(TAB_KEY, value);
		} catch {
			/* The choice only lasts for this page load. */
		}
	};

	const url = $derived(`${origin}/mcp`);
	const connect = $derived(connectGuides(url));
	const intro = $derived(connectIntro(url));
</script>

<div class="space-y-4">
	<MarkdownViewer source={intro} />
	<Tabs.Root value={agent} onValueChange={chooseAgent} class="gap-4">
		<div class="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
			<Tabs.List class="h-auto w-max justify-start gap-1 bg-transparent p-0">
				{#each tabs as tab (tab.id)}
					<Tabs.Trigger
						value={tab.id}
						class="h-auto flex-none rounded-lg border border-transparent px-3 py-2 data-active:border-border data-active:bg-card data-active:shadow-xs"
					>
						{tab.label}
					</Tabs.Trigger>
				{/each}
			</Tabs.List>
		</div>
		{#each tabs as tab (tab.id)}
			<Tabs.Content value={tab.id}>
				<MarkdownViewer source={connect[tab.id]} />
			</Tabs.Content>
		{/each}
	</Tabs.Root>
</div>
