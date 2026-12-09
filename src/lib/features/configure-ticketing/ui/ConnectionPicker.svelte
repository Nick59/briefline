<script lang="ts">
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import type { TicketingFormModel } from '../model/ticketing-form.svelte.ts';

	let { model }: { model: TicketingFormModel } = $props();
</script>

<Field
	label="Ticketing connection"
	for="ticketing-connection"
	hint="Every project of the team syncs here. Connections are managed in the Ticketing menu."
>
	<ChoiceSelect
		id="ticketing-connection"
		bind:value={model.connectionId}
		options={model.connectionOptions}
		class="sm:w-96"
		onchange={() => model.clearTarget()}
	/>
</Field>
