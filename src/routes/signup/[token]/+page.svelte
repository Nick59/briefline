<script lang="ts">
	import { SignupPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Create your account · Briefline</title></svelte:head>
<SignupPage email={data.email} {form} />
