<script lang="ts">
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import type { TicketingFormModel } from '../model/ticketing-form.svelte.ts';

	let { model }: { model: TicketingFormModel } = $props();
</script>

{#each model.fields as field (field.name)}
	<Field
		label={field.label + (field.required ? '' : ' (optional)')}
		for="target-{field.name}"
		hint={field.help}
	>
		{#if field.picker === 'projects' && model.projects.length}
			<ChoiceSelect
				id="target-{field.name}"
				bind:value={model.target[field.name]}
				options={model.projectOptions(model.target[field.name])}
				placeholder="Select a project"
				class="sm:w-96"
				onchange={() => void model.loadStates()}
			/>
		{:else}
			<Input
				id="target-{field.name}"
				bind:value={model.target[field.name]}
				required={field.required}
				placeholder={field.placeholder}
			/>
			{#if field.picker === 'projects' && model.projectsError}
				<p class="mt-1 text-sm text-destructive">
					Could not load the project list ({model.projectsError}). Enter the ID by hand.
				</p>
			{/if}
		{/if}
	</Field>
{/each}
