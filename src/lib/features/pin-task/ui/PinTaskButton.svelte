<script lang="ts">
	import PinIcon from '@lucide/svelte/icons/pin';
	import type { Task } from '#lib/shared/domain/types.ts';
	import * as DropdownMenu from '#lib/shared/ui/primitives/dropdown-menu/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { runOperation } from '#lib/shared/lib/run-operation.ts';

	let { task, team }: { task: Task; team: { id: string; name: string } } = $props();

	const pin = (board: string, label: string) =>
		runOperation(
			'pin_task',
			{ task: task.id, board },
			{ success: `Pinned to ${label}`, refresh: false }
		);
</script>

{#if !task.cancelledAt}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button {...props} variant="outline" size="sm"><PinIcon />Pin</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end">
			<DropdownMenu.Item onSelect={() => pin('personal', 'your board')}>Personal</DropdownMenu.Item>
			<DropdownMenu.Item onSelect={() => pin(team.id, `the ${team.name} board`)}>
				{team.name}
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
{/if}
