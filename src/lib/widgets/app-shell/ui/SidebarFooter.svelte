<script lang="ts">
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { cn } from '#lib/shared/lib/utils.ts';
	import ReminderBell from './ReminderBell.svelte';
	import UserMenu from './UserMenu.svelte';

	interface Props {
		userName: string;
		onnavigate?: () => void;
	}

	let { userName, onnavigate }: Props = $props();
</script>

<div class="flex items-center justify-between gap-2 border-t pt-2">
	<UserMenu name={userName} />
	<div class="flex items-center gap-0.5">
		<ReminderBell {onnavigate} />
		<Button
			href={resolve('/settings')}
			onclick={onnavigate}
			variant="ghost"
			size="icon-sm"
			aria-label="Settings"
			class={cn(page.url.pathname.startsWith('/settings') && 'bg-sidebar-accent')}
		>
			<SettingsIcon />
		</Button>
	</div>
</div>
