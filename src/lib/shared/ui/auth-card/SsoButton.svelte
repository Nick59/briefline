<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	interface Props {
		name: string;
		next: string;
	}

	let { name, next }: Props = $props();
	const href = $derived(
		resolve('/login/oidc') + (next === '/' ? '' : `?next=${encodeURIComponent(next)}`)
	);
</script>

<!-- A full navigation: the provider answers with a redirect that the client router cannot follow. -->
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
<Button {href} variant="outline" data-sveltekit-reload>Sign in with {name}</Button>
