<script lang="ts">
	import {
		MIN_PASSWORD_SCORE,
		passwordStrength,
		type PasswordStrength
	} from '#lib/shared/domain/password-strength.ts';
	import { cn } from '#lib/shared/lib/utils.ts';

	interface Props {
		password: string;
		/** Words the password must not be built from, such as the email. */
		userInputs?: string[];
		/** True once the score reaches the minimum the server enforces. */
		acceptable?: boolean;
	}

	// The parent reads the bound value; the rule cannot see through $bindable.
	// eslint-disable-next-line no-useless-assignment
	let { password, userInputs = [], acceptable = $bindable() }: Props = $props();

	const LABELS = ['Too weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
	const COLORS = ['bg-danger', 'bg-danger', 'bg-warning', 'bg-success', 'bg-success'];

	let result = $state<PasswordStrength | null>(null);

	$effect(() => {
		const value = password;
		const inputs = userInputs;
		let stale = false;
		if (!value) result = null;
		else
			void passwordStrength(value, inputs).then((next) => {
				if (!stale) result = next;
			});
		return () => (stale = true);
	});

	$effect(() => {
		acceptable = result !== null && result.score >= MIN_PASSWORD_SCORE;
	});
</script>

<div class="grid gap-1.5">
	<div class="flex gap-1" aria-hidden="true">
		{#each LABELS as _, index (index)}
			<div
				class={cn(
					'h-1.5 flex-1 rounded-full bg-muted',
					result && index <= result.score && COLORS[result.score]
				)}
			></div>
		{/each}
	</div>
	<p class="min-h-4 text-xs text-muted-foreground" aria-live="polite">
		{#if result}
			Strength: {LABELS[result.score]}{result.score < MIN_PASSWORD_SCORE && result.warning
				? `. ${result.warning}`
				: ''}
		{/if}
	</p>
</div>
