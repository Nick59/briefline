<script lang="ts" module>
	import type { StampSize } from '#lib/shared/domain/constants.ts';

	const SIZE_CLASS: Record<StampSize, string> = {
		s: 'h-5 px-2 text-[0.625rem]',
		m: 'h-6 px-2.5 text-xs',
		l: 'h-8 px-3 text-sm',
		xl: 'h-10 px-4 text-base'
	};
</script>

<script lang="ts">
	import { stampTone } from '#lib/shared/config/tokens/index.ts';
	import { DEFAULT_STAMP_SIZE, type StampColor } from '#lib/shared/domain/constants.ts';
	import { cn } from '#lib/shared/lib/utils.ts';

	interface Props {
		label: string;
		color: StampColor;
		size?: StampSize;
		class?: string;
	}

	let { label, color, size = DEFAULT_STAMP_SIZE, class: className }: Props = $props();
</script>

<span
	class={cn(
		'inline-flex max-w-full items-center rounded-full border font-medium whitespace-nowrap',
		SIZE_CLASS[size],
		stampTone[color].pill,
		className
	)}
>
	<span class="truncate">{label}</span>
</span>
