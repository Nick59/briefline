<script lang="ts">
	import { ForgotPasswordPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head><title>Reset password · Briefline</title></svelte:head>
<ForgotPasswordPage {form} />
