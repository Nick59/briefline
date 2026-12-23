<script lang="ts">
	import BookOpenIcon from '@lucide/svelte/icons/book-open';
	import XIcon from '@lucide/svelte/icons/x';
	import SparklesIcon from '@lucide/svelte/icons/sparkles';
	import FileCodeIcon from '@lucide/svelte/icons/file-code-2';
	import * as Tabs from '#lib/shared/ui/primitives/tabs/index.js';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.js';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { MarkdownViewer, type MarkdownExtension } from '#lib/shared/ui/markdown/index.ts';
	import type { Spec } from '#lib/shared/domain/types.ts';
	import { SpecBrief, SpecKindBadge } from '#lib/entities/spec/index.ts';

	interface Props {
		spec: Spec;
		extensions?: MarkdownExtension[];
		view?: 'brief' | 'source';
		onopen?: () => void;
	}

	let { spec, extensions = [], view = $bindable('brief'), onopen }: Props = $props();
	let open = $state(false);
</script>

<Dialog.Root bind:open onOpenChange={(value) => value && onopen?.()}>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="sm"
				class="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
				aria-label="Read mode"
				data-action-label="Read mode"
			>
				<BookOpenIcon /><span class="hidden sm:inline">Read mode</span>
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content
		showCloseButton={false}
		class="inset-0 top-0 left-0 h-dvh max-h-none w-screen max-w-none translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)] gap-0 rounded-none bg-background p-0 sm:max-w-none"
	>
		<header
			class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2 sm:flex-nowrap sm:px-4"
		>
			<div class="flex min-w-0 flex-1 items-center gap-2">
				<SpecKindBadge kind={spec.kind} />
				<Dialog.Title class="truncate text-base font-semibold">{spec.title}</Dialog.Title>
			</div>
			<Dialog.Description class="sr-only">Full screen reading view of this spec.</Dialog.Description
			>
			<Dialog.Close>
				{#snippet child({ props })}
					<Button
						{...props}
						variant="ghost"
						size="icon-sm"
						class="shrink-0 sm:order-last pointer-coarse:size-11"
						aria-label="Close read mode"><XIcon /></Button
					>
				{/snippet}
			</Dialog.Close>
			<Tabs.Root bind:value={view} class="min-w-0 basis-full sm:order-0 sm:basis-auto">
				<Tabs.List class="max-w-full max-sm:h-10 max-sm:w-full">
					<Tabs.Trigger value="brief"><SparklesIcon />Human brief</Tabs.Trigger>
					<Tabs.Trigger value="source"><FileCodeIcon />AI source</Tabs.Trigger>
				</Tabs.List>
			</Tabs.Root>
		</header>
		<div class="min-h-0 overflow-y-auto overscroll-contain">
			<div class="mx-auto max-w-3xl px-3 py-5 sm:px-5 sm:py-12">
				{#if view === 'brief'}
					<SpecBrief {spec} {extensions} class="text-lg">
						{#snippet empty()}
							<p class="text-muted-foreground">
								No human brief yet. Close read mode and use Translate for humans to write one.
							</p>
						{/snippet}
					</SpecBrief>
				{:else}
					<MarkdownViewer source={spec.content} {extensions} class="prose-lg leading-8" />
				{/if}
			</div>
		</div>
	</Dialog.Content>
</Dialog.Root>
