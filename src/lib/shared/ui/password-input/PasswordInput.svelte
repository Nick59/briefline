<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import EyeIcon from '@lucide/svelte/icons/eye';
	import EyeOffIcon from '@lucide/svelte/icons/eye-off';
	import { cn } from '#lib/shared/lib/utils.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';

	type Props = Omit<HTMLInputAttributes, 'type' | 'files'>;

	let { value = $bindable(), class: className, id, ...restProps }: Props = $props();

	let visible = $state(false);
</script>

<div class="relative">
	<Input
		{id}
		type={visible ? 'text' : 'password'}
		class={cn('pr-9', className)}
		bind:value
		{...restProps}
	/>
	<Button
		type="button"
		variant="ghost"
		size="icon-sm"
		class="absolute top-0 right-0"
		aria-label={visible ? 'Hide password' : 'Show password'}
		aria-pressed={visible}
		aria-controls={id}
		onclick={() => (visible = !visible)}
	>
		{#if visible}<EyeOffIcon />{:else}<EyeIcon />{/if}
	</Button>
</div>
