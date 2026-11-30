<script lang="ts">
	import { SignupPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Sign up · Briefline</title></svelte:head>
<SignupPage next={data.next} oidc={data.oidc} {form} />
