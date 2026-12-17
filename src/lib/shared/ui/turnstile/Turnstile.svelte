<script lang="ts">
	import { loadTurnstile } from '#lib/shared/lib/turnstile.ts';
	import { cn } from '#lib/shared/lib/utils';

	interface Props {
		siteKey: string;
		action: string;
		class?: string;
	}

	let { siteKey, action, class: className }: Props = $props();

	function widget(el: HTMLElement) {
		let id: string | undefined;
		let removed = false;
		loadTurnstile()
			.then((api) => {
				if (!removed) id = api.render(el, { sitekey: siteKey, action });
			})
			.catch(() => {});
		return () => {
			removed = true;
			if (id) window.turnstile?.remove(id);
		};
	}
</script>

<div class={cn(className)} {@attach widget}></div>
