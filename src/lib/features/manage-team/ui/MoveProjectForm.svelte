<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';
	import { ChoiceSelect } from '#lib/shared/ui/choice-select/index.ts';
	import { ConfirmAction } from '#lib/shared/ui/confirm-action/index.ts';
	import { postAction } from '../model/post-action.ts';

	interface Props {
		teamId: string;
		/** A linked ticketing connection belongs to the team and cannot follow the project. */
		linked: boolean;
	}

	let { teamId, linked }: Props = $props();

	const teams = $derived(
		(page.data.teams ?? []) as { id: string; name: string; isPersonal: boolean; role: string }[]
	);
	const current = $derived(teams.find((t) => t.id === teamId));
	let picked = $state<string | null>(null);
	const target = $derived(picked ?? teamId);
	const options = $derived(
		teams.map((t) => ({ value: t.id, label: t.isPersonal ? `${t.name} (personal)` : t.name }))
	);
	const chosen = $derived(options.find((o) => o.value === target));

	async function move() {
		const outcome = await postAction('move', { team: target }, 'Project moved');
		if (outcome.ok) picked = null;
	}
</script>

{#if current?.role !== 'owner'}
	<p class="text-sm text-muted-foreground">
		Only the owner of {current?.name ?? 'the team'} can move this project.
	</p>
{:else if options.length < 2}
	<p class="text-sm text-muted-foreground">Join or create another team to move this project.</p>
{:else}
	<div class="flex items-end gap-3">
		<Field label="Team" for="project-move-team" class="flex-1">
			<ChoiceSelect
				id="project-move-team"
				bind:value={() => target, (v) => (picked = v)}
				{options}
			/>
		</Field>
		<ConfirmAction
			title="Move to {chosen?.label}?"
			description="Everyone in that team sees the project, and people in {current?.name} lose access to it."
			confirmLabel="Move"
			onconfirm={move}
		>
			{#snippet trigger({ props })}
				<Button {...props} variant="outline" disabled={target === teamId || linked}>Move</Button>
			{/snippet}
		</ConfirmAction>
	</div>
	{#if linked}
		<p class="mt-2 text-xs text-muted-foreground">
			Unlink the ticketing connection before moving this project.
		</p>
	{/if}
{/if}
