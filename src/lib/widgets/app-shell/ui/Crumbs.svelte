<script lang="ts">
	import * as Breadcrumb from '#lib/shared/ui/primitives/breadcrumb/index.ts';

	let { items }: { items: { label: string; href?: string; mono?: boolean }[] } = $props();
</script>

<Breadcrumb.Root aria-label="Breadcrumb">
	<Breadcrumb.List class="gap-1">
		{#each items as item, i (i)}
			{@const style = item.mono ? 'font-mono text-xs' : ''}
			{#if i > 0}<Breadcrumb.Separator class="opacity-60" />{/if}
			<Breadcrumb.Item class="max-w-full min-w-0">
				{#if item.href}
					<Breadcrumb.Link
						href={item.href}
						class="block truncate max-sm:py-3 max-sm:leading-5 {style}"
						>{item.label}</Breadcrumb.Link
					>
				{:else}
					<Breadcrumb.Page class="block truncate {style}">{item.label}</Breadcrumb.Page>
				{/if}
			</Breadcrumb.Item>
		{/each}
	</Breadcrumb.List>
</Breadcrumb.Root>
