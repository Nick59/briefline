<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';

	interface Props {
		name: string;
		next: string;
		rememberMe: boolean;
	}

	let { name, next, rememberMe }: Props = $props();
	const href = $derived.by(() => {
		const params = new SvelteURLSearchParams();
		if (next !== '/') params.set('next', next);
		if (rememberMe) params.set('rememberMe', 'on');
		const query = params.toString();
		return resolve('/login/oidc') + (query ? `?${query}` : '');
	});
</script>

<!-- A full navigation: the provider answers with a redirect that the client router cannot follow. -->
<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- built from resolve() plus a same-site next -->
<Button {href} variant="outline" data-sveltekit-reload>Sign in with {name}</Button>
