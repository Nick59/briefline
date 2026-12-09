<script lang="ts">
	import { MarkdownViewer } from '#lib/shared/ui/markdown/index.ts';
	import { AGENT_RULES, restGuide } from '../model/docs-text.ts';
	import McpSetup from './McpSetup.svelte';
	import OperationTable, { type OperationInfo } from './OperationTable.svelte';

	let { origin, operations }: { origin: string; operations: OperationInfo[] } = $props();
</script>

<div class="max-w-5xl space-y-10">
	<p class="text-sm text-muted-foreground">
		Everything in the dashboard is available to AI agents and scripts. Agents sign in with OAuth,
		once per client, and act as the person who approved them. Revoke a client under Settings,
		Connected apps.
	</p>

	<McpSetup {origin} />
	<MarkdownViewer source={AGENT_RULES} />
	<MarkdownViewer source={restGuide(origin)} />
	<OperationTable {operations} />
</div>
