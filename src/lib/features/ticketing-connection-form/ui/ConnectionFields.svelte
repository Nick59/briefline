<script lang="ts">
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import type { ConnectionForm } from '../model/connection-form.svelte.ts';

	let { form }: { form: ConnectionForm } = $props();
	const connection = $derived(form.connection);
	const provider = $derived(form.provider);
</script>

<Field label="Ticketing system" for="connection-provider">
	{#if connection}
		<Input id="connection-provider" value={provider?.label ?? connection.provider} disabled />
	{:else}
		<ChoiceSelect
			id="connection-provider"
			bind:value={form.providerId}
			options={form.providerOptions}
		/>
	{/if}
</Field>
{#if provider}<p class="-mt-2 text-sm text-muted-foreground">{provider.description}</p>{/if}

{#if !connection && form.teams.length > 1}
	<Field label="Team" for="connection-team" hint="Only projects of this team can use it.">
		<ChoiceSelect
			id="connection-team"
			bind:value={() => form.team, (value) => (form.chosenTeam = value)}
			options={form.teamOptions}
		/>
	</Field>
{/if}

<Field label="Name" for="connection-name" hint="Shown when a project picks a connection.">
	<Input
		id="connection-name"
		bind:value={form.name}
		required
		maxlength={120}
		placeholder="Acme Plane"
	/>
</Field>

{#each form.fields as field (field.name)}
	<Field
		label={field.label + (field.required ? '' : ' (optional)')}
		for="connection-{field.name}"
		hint={field.help}
	>
		<Input
			id="connection-{field.name}"
			bind:value={form.settings[field.name]}
			required={field.required}
			placeholder={field.placeholder}
		/>
	</Field>
{/each}
