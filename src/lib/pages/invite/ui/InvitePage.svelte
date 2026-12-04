<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		team: { name: string };
		signedIn: boolean;
		next: string;
	}

	let { team, signedIn, next }: Props = $props();
	const query = $derived(`?next=${encodeURIComponent(next)}`);
</script>

<AuthCard title="Join {team.name}" description="You were invited to this team on Briefline.">
	{#if signedIn}
		<form method="POST" action="?/join" use:enhance>
			<Button type="submit" class="w-full">Join team</Button>
		</form>
	{:else}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() plus a same-site next -->
		<Button href={resolve('/login') + query} class="w-full">Continue</Button>
	{/if}
</AuthCard>
