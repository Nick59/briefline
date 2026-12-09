<script lang="ts">
	import UserIcon from '@lucide/svelte/icons/user-round';
	import LogOutIcon from '@lucide/svelte/icons/log-out';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	let { name }: { name: string } = $props();
</script>

<div class="flex min-w-0 items-center gap-1">
	<span class="flex min-w-0 items-center gap-2 px-2 py-1 text-sm text-muted-foreground">
		<UserIcon class="size-4 shrink-0" />
		<span class="truncate" data-testid="user-name">{name}</span>
	</span>
	<form method="POST" action="/logout">
		<Button type="submit" variant="ghost" size="icon-sm" aria-label="Sign out">
			<LogOutIcon />
		</Button>
	</form>
</div>
