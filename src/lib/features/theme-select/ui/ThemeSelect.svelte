<script lang="ts">
	import MoonIcon from '@lucide/svelte/icons/moon';
	import MonitorIcon from '@lucide/svelte/icons/monitor';
	import SunIcon from '@lucide/svelte/icons/sun';
	import { setMode, userPrefersMode } from 'mode-watcher';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { cn } from '#lib/shared/lib/utils.ts';

	const options = [
		{ value: 'light', label: 'Light', icon: SunIcon },
		{ value: 'dark', label: 'Dark', icon: MoonIcon },
		{ value: 'system', label: 'System', icon: MonitorIcon }
	] as const;
</script>

<div
	role="radiogroup"
	aria-label="Theme"
	class="grid grid-cols-3 gap-1 rounded-lg border p-1 sm:inline-flex"
>
	{#each options as option (option.value)}
		{@const checked = userPrefersMode.current === option.value}
		<Button
			variant="ghost"
			type="button"
			role="radio"
			aria-checked={checked}
			onclick={() => setMode(option.value)}
			class={cn(
				'h-auto flex-col gap-1 px-1 py-2 font-normal text-muted-foreground sm:flex-row sm:gap-2 sm:px-3 sm:py-1.5',
				checked && 'bg-muted font-medium text-foreground'
			)}
		>
			<option.icon class="size-4" />{option.label}
		</Button>
	{/each}
</div>
