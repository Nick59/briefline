<script lang="ts">
	import { Switch } from '#lib/shared/ui/primitives/switch/index.js';
	import { Label } from '#lib/shared/ui/primitives/label/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import type { TicketingFormModel } from '../model/ticketing-form.svelte.ts';

	const PULL_OPTIONS = [
		{ value: '5', label: '5 minutes' },
		{ value: '10', label: '10 minutes' }
	];

	let { model }: { model: TicketingFormModel } = $props();
</script>

<div class="grid gap-3">
	<div class="flex items-center gap-3">
		<Switch id="ticketing-auto" bind:checked={model.autoSync} />
		<Label for="ticketing-auto" class="font-normal"
			>Sync task progress, descriptions and comments automatically</Label
		>
	</div>
	{#if model.provider?.supportsPull}
		<div class="flex items-center gap-3">
			<Switch id="ticketing-pull" bind:checked={model.autoPull} />
			<Label for="ticketing-pull" class="font-normal">Pull ticket changes automatically</Label>
		</div>
		{#if model.autoPull}
			<Field label="Pull every" for="ticketing-pull-minutes">
				<ChoiceSelect
					id="ticketing-pull-minutes"
					bind:value={model.pullMinutes}
					options={PULL_OPTIONS}
					class="sm:w-40"
				/>
			</Field>
		{/if}
	{/if}
</div>
