<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	import type { ProjectSummary } from '#lib/shared/domain/types.ts';
	import { pluralize } from '#lib/shared/lib/format.ts';
	import { ProgressBar } from '#lib/shared/ui/progress/index.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';

	interface Props extends HTMLAttributes<HTMLElement> {
		project: ProjectSummary;
		href: string;
	}

	let { project, href, class: className, ...rest }: Props = $props();
</script>

<article
	class={cn(
		'group relative flex min-w-0 items-center gap-2 px-2 py-2.5 transition-colors hover:bg-sunken sm:gap-3',
		className
	)}
	{...rest}
>
	<span
		class="grid h-6 w-9 shrink-0 place-items-center rounded bg-muted font-mono text-[11px] font-medium text-muted-foreground"
	>
		{project.key.slice(0, 4)}
	</span>
	<h3 class="min-w-0 truncate font-medium">
		<a
			{href}
			class="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
		>
			{project.name}
		</a>
	</h3>
	<p class="hidden min-w-0 flex-1 truncate text-sm text-muted-foreground md:block">
		{project.description}
	</p>
	{#if project.ticketing.provider}
		<span class="hidden shrink-0 lg:block">
			<ToneBadge tone="neutral" variant="dot">Synced with {project.ticketing.provider}</ToneBadge>
		</span>
	{/if}
	<span class="ml-auto shrink-0 text-xs text-muted-foreground md:ml-0">
		{pluralize(project.epicCount, 'epic')}
	</span>
	<ProgressBar
		class="hidden w-20 shrink-0 sm:block"
		value={project.progress.percent}
		tone="status-done"
		label="{project.name} progress"
	/>
	<span class="w-9 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
		{project.progress.percent}%
	</span>
</article>
