<script lang="ts">
	import { ResetPasswordPage } from '#lib/pages/index.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head><title>New password · Briefline</title></svelte:head>
<ResetPasswordPage {form} />
