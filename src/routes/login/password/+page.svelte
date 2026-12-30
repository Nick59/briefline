<script lang="ts">
	import { LoginPasswordPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Sign in · Briefline</title></svelte:head>
<LoginPasswordPage
	email={data.email}
	next={data.next}
	oidc={data.oidc}
	rememberMe={data.rememberMe}
	{form}
/>
