<script lang="ts">
	import './layout.css';
	import { onMount, untrack } from 'svelte';
	import { ModeWatcher } from 'mode-watcher';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { Toaster } from '#lib/shared/ui/primitives/sonner/index.js';
	import { TooltipProvider } from '#lib/shared/ui/primitives/tooltip/index.js';
	import { QuickJump } from '#lib/features/quick-jump/index.ts';
	import { AppShell } from '#lib/widgets/app-shell/index.ts';
	import { LiveActivity, provideLiveActivity } from '#lib/shared/lib/live-activity/index.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const live = new LiveActivity();
	provideLiveActivity(live);
	// Set during setup so the first paint, including the server render, shows the right agents.
	untrack(() => live.setPresence(data.presence));
	$effect.pre(() => live.setPresence(data.presence));

	const eventsUrl = $derived(
		page.params.team && page.params.project && data.activeProjectId
			? resolve('/projects/[team]/[project]/events', {
					team: page.params.team,
					project: page.params.project
				})
			: null
	);
	const streaming = $derived(data.user !== null);

	onMount(() => {
		live.startPresenceClock();
		return () => live.stopPresenceClock();
	});

	$effect(() => {
		if (!streaming) return;
		const url = eventsUrl;
		untrack(() => live.connect(url));
		return () => live.disconnect();
	});
</script>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href={favicon} />
	<meta name="application-name" content="Briefline" />
	<meta
		name="description"
		content="Track what AI agents plan and ship, with clear specs, progress, and human briefs."
	/>
</svelte:head>

<ModeWatcher />
<Toaster richColors position="bottom-right" />

<TooltipProvider>
	{#if data.user === null || data.profile === null}
		{@render children()}
	{:else}
		<AppShell
			projects={data.projects}
			activeProjectId={data.activeProjectId}
			activeEpics={data.activeEpics}
			userName={data.user.name}
			inboxCount={data.inboxCount}
		>
			{@render children()}
		</AppShell>
		<QuickJump />
	{/if}
</TooltipProvider>
