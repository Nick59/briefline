<script lang="ts">
	import { BOARD_TEXT_MAX } from '#lib/shared/domain/schemas.ts';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.ts';
	import * as Dialog from '#lib/shared/ui/primitives/dialog/index.ts';
	import { Textarea } from '#lib/shared/ui/primitives/textarea/index.ts';

	interface Props {
		open: boolean;
		onadd: (text: string) => void;
	}

	let { open = $bindable(), onadd }: Props = $props();

	const id = $props.id();
	let text = $state('');
	const trimmed = $derived(text.trim());

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!trimmed) return;
		onadd(trimmed);
		text = '';
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-lg">
		<form class="grid gap-4" onsubmit={submit}>
			<Dialog.Header>
				<Dialog.Title>New note</Dialog.Title>
			</Dialog.Header>
			<Field label="Note" for="{id}-text" hint="Markdown works.">
				<Textarea id="{id}-text" bind:value={text} maxlength={BOARD_TEXT_MAX} rows={6} />
			</Field>
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}>Cancel</Button>
				<Button type="submit" disabled={!trimmed}>Add</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
