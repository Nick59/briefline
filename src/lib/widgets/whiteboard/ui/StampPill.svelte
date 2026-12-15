<script lang="ts">
	import { stampTone } from '#lib/shared/config/tokens/index.ts';
	import type { StampColor } from '#lib/shared/domain/constants.ts';
	import { cn } from '#lib/shared/lib/utils.ts';

	interface Props {
		label: string;
		color: StampColor;
		class?: string;
	}

	let { label, color, class: className }: Props = $props();
</script>

<span
	class={cn(
		'inline-flex h-6 max-w-full items-center rounded-full border px-2.5 text-xs font-medium whitespace-nowrap',
		stampTone[color].pill,
		className
	)}
>
	<span class="truncate">{label}</span>
</span>
