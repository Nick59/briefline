<script lang="ts">
	import { ActionGroup } from '#lib/shared/ui/action-group/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import PencilIcon from '@lucide/svelte/icons/pencil';
	import Trash2Icon from '@lucide/svelte/icons/trash-2';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';

	let { onedit, onremove }: { onedit: () => void; onremove: () => Promise<unknown> } = $props();
</script>

<ActionGroup label="Comment actions" iconOnly class="flex items-center">
	<Button
		variant="ghost"
		size="icon-sm"
		class="text-muted-foreground"
		aria-label="Edit comment"
		data-action-label="Edit comment"
		onclick={onedit}><PencilIcon /></Button
	>
	<ConfirmAction
		title="Delete comment?"
		description="This comment is removed for everyone."
		onconfirm={onremove}
	>
		{#snippet trigger({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				class="text-muted-foreground hover:text-danger"
				aria-label="Delete comment"
				data-action-label="Delete comment"><Trash2Icon /></Button
			>
		{/snippet}
	</ConfirmAction>
</ActionGroup>
