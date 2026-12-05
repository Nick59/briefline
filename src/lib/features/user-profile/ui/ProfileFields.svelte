<script lang="ts">
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import {
		CODING_LEVELS,
		CODING_LEVEL_LABELS,
		PROFILE_ROLES,
		PROFILE_ROLE_LABELS,
		type CodingLevel,
		type ProfileRole
	} from '#lib/shared/domain/constants.ts';
	import ChoiceList from './ChoiceList.svelte';

	interface Props {
		name: string;
		role: ProfileRole;
		roleOther: string;
		codingLevel: CodingLevel;
	}

	let {
		name = $bindable(),
		role = $bindable(),
		roleOther = $bindable(),
		codingLevel = $bindable()
	}: Props = $props();

	const roleOptions = PROFILE_ROLES.map((value) => ({ value, label: PROFILE_ROLE_LABELS[value] }));
	const levelOptions = CODING_LEVELS.map((value) => ({
		value,
		label: CODING_LEVEL_LABELS[value].label,
		hint: CODING_LEVEL_LABELS[value].hint
	}));
</script>

<Field label="Name" for="profile-name">
	<Input
		id="profile-name"
		name="name"
		bind:value={name}
		required
		maxlength={60}
		autocomplete="name"
		placeholder="Alex"
	/>
</Field>
<ChoiceList name="role" legend="What's your role?" options={roleOptions} bind:value={role} />
{#if role === 'other'}
	<Field label="Your role" for="profile-role-other">
		<Input
			id="profile-role-other"
			name="roleOther"
			bind:value={roleOther}
			maxlength={80}
			placeholder="Data analyst"
		/>
	</Field>
{/if}
<ChoiceList
	name="codingLevel"
	legend="How comfortable are you with code?"
	options={levelOptions}
	bind:value={codingLevel}
/>
