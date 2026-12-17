<script lang="ts">
	import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
	import RotateCwIcon from '@lucide/svelte/icons/rotate-cw';
	import XIcon from '@lucide/svelte/icons/x';
	import { Badge } from '#lib/shared/ui/primitives/badge/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import * as DropdownMenu from '#lib/shared/ui/primitives/dropdown-menu/index.js';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { RelativeTime } from '#lib/shared/ui/relative-time/index.ts';
	import { postAction } from '../model/post-action.ts';

	interface Props {
		invite: { id: string; email: string; expiresAt: string; createdAt: string };
	}

	let { invite }: Props = $props();
	let confirming = $state(false);
</script>

<li
	class="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/50"
	data-testid="invite"
>
	<span
		class="hidden size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium sm:flex"
		aria-hidden="true">{invite.email.charAt(0).toUpperCase()}</span
	>
	<div class="min-w-0 flex-1">
		<p class="text-sm font-medium wrap-anywhere">{invite.email}</p>
		<p class="text-xs text-muted-foreground">
			Sent <RelativeTime value={invite.createdAt} /> · expires <RelativeTime
				value={invite.expiresAt}
			/>
		</p>
	</div>
	<Badge class="hidden sm:inline-flex" variant="outline">Pending</Badge>
	<DropdownMenu.Root>
		<DropdownMenu.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					variant="ghost"
					size="icon-sm"
					aria-label="Invite actions for {invite.email}"
				>
					<EllipsisIcon />
				</Button>
			{/snippet}
		</DropdownMenu.Trigger>
		<DropdownMenu.Content align="end" class="w-44">
			<DropdownMenu.Item
				onSelect={() => postAction('resend', { invite: invite.id }, 'Invite resent')}
			>
				<RotateCwIcon /> Resend invite
			</DropdownMenu.Item>
			<DropdownMenu.Item variant="destructive" onSelect={() => (confirming = true)}>
				<XIcon /> Cancel invite
			</DropdownMenu.Item>
		</DropdownMenu.Content>
	</DropdownMenu.Root>
	<ConfirmAction
		bind:open={confirming}
		title="Cancel this invite?"
		description="The link stops working right away."
		confirmLabel="Cancel invite"
		onconfirm={() => postAction('revoke', { invite: invite.id }, 'Invite cancelled')}
	/>
</li>
