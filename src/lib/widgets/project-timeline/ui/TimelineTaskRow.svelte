<script lang="ts">
	import { displayKey, displayKeyTitle } from '#lib/shared/domain/display-key.ts';
	import type { Sortable } from '#lib/shared/lib/dnd/index.ts';
	import type { EpicSummary, Task } from '#lib/shared/domain/types.ts';
	import { taskTintClass } from '#lib/shared/config/tokens/index.ts';
	import { cn } from '#lib/shared/lib/utils.ts';
	import { ToneBadge } from '#lib/shared/ui/tone-badge/index.ts';
	import { KeyChip } from '#lib/shared/ui/key-chip/index.ts';
	import { ReorderMenu } from '#lib/shared/ui/reorder-menu/index.ts';
	import * as Menu from '#lib/shared/ui/primitives/dropdown-menu/index.js';
	import { TaskStageStrip } from '#lib/entities/task/index.ts';

	interface Props {
		task: Task;
		href: string;
		sortable: Sortable;
		zone: string;
		canUp: boolean;
		canDown: boolean;
		onmove: (direction: -1 | 1) => Promise<void>;
		destinations: EpicSummary[];
		ontransfer: (id: string) => Promise<void>;
	}

	let { task, href, sortable, zone, canUp, canDown, onmove, destinations, ontransfer }: Props =
		$props();
</script>

<li
	{@attach sortable && !task.cancelledAt ? sortable.item(task.id, zone) : () => {}}
	class={cn(
		'flex min-w-0 items-center rounded-md',
		taskTintClass(task.stages),
		!task.cancelledAt && 'cursor-grab touch-manipulation [-webkit-touch-callout:none]',
		sortable.active?.id === task.id && 'opacity-40'
	)}
>
	<a
		{href}
		class={cn(
			'grid min-h-10 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent sm:grid-cols-[auto_minmax(0,1fr)_auto]',
			task.cancelledAt && 'opacity-60',
			task.blockedAt && !task.cancelledAt && 'opacity-75'
		)}
	>
		<div class="col-span-2 min-w-0 sm:col-span-1">
			<KeyChip value={displayKey(task)} title={displayKeyTitle(task)} />
		</div>
		<span class={cn('truncate', task.cancelledAt && 'line-through')}>{task.title}</span>
		{#if task.cancelledAt}
			<ToneBadge tone="neutral">Cancelled</ToneBadge>
		{:else if task.blockedAt}
			<ToneBadge tone="warning">Blocked</ToneBadge>
		{:else}
			<TaskStageStrip stages={task.stages} size={12} />
		{/if}
	</a>
	{#if !task.cancelledAt && (canUp || canDown || destinations.length)}
		<ReorderMenu label="Move {displayKey(task)}" {canUp} {canDown} {onmove}>
			{#snippet more()}
				{#if destinations.length}
					<Menu.Separator />
					<Menu.Group>
						<Menu.Label>Move to epic</Menu.Label>
						{#each destinations as epic (epic.id)}
							<Menu.Item class="wrap-anywhere" onSelect={() => void ontransfer(epic.id)}>
								{epic.title}
							</Menu.Item>
						{/each}
					</Menu.Group>
				{/if}
			{/snippet}
		</ReorderMenu>
	{/if}
</li>
