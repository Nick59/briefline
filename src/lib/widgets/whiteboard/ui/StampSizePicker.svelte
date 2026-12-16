<script lang="ts">
	import { STAMP_SIZES, type StampSize } from '#lib/shared/domain/constants.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';

	interface Props {
		value: StampSize;
		onchange: (size: StampSize) => void;
	}

	let { value, onchange }: Props = $props();
</script>

<div class="mt-3 flex items-center gap-2" role="group" aria-label="Size">
	<span class="text-sm text-muted-foreground" aria-hidden="true">Size</span>
	{#each STAMP_SIZES as size (size)}
		<Button
			variant={size === value ? 'secondary' : 'outline'}
			size="xs"
			aria-pressed={size === value}
			onclick={() => onchange(size)}>{size.toUpperCase()}</Button
		>
	{/each}
</div>
