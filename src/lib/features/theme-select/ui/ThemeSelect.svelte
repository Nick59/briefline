<script lang="ts">
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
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

<ChoiceSelect
	label="Theme"
	class="w-fit data-[size=default]:h-11 sm:hidden"
	{options}
	bind:value={() => userPrefersMode.current ?? 'system', setMode}
/>

<div role="radiogroup" aria-label="Theme" class="hidden gap-1 rounded-lg border p-1 sm:inline-flex">
	{#each options as option (option.value)}
		{@const checked = userPrefersMode.current === option.value}
		<Button
			variant="ghost"
			type="button"
			role="radio"
			aria-checked={checked}
			onclick={() => setMode(option.value)}
			class={cn(
				'h-auto gap-2 px-3 py-1.5 font-normal text-muted-foreground',
				checked && 'bg-muted font-medium text-foreground'
			)}
		>
			<option.icon class="size-4" />{option.label}
		</Button>
	{/each}
</div>
