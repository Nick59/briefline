<script lang="ts">
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { Input } from '#lib/shared/ui/primitives/input/index.js';
	import { Field } from '#lib/shared/ui/field/index.ts';

	interface Props {
		callbackUrl: string;
	}

	let { callbackUrl }: Props = $props();
	let copied = $state<'done' | 'failed' | null>(null);

	async function copy() {
		try {
			await navigator.clipboard.writeText(callbackUrl);
			copied = 'done';
		} catch {
			copied = 'failed';
		}
	}
</script>

<AuthCard
	title="Paste this link in the application"
	description="Paste it in the application that is waiting in your terminal."
>
	<p class="text-sm">
		The link works once and expires in 10 minutes. Do not share it with anyone: it gives access to
		your account.
	</p>
	<Field label="Callback link" for="callback-url">
		<Input
			id="callback-url"
			readonly
			value={callbackUrl}
			class="font-mono"
			onfocus={(event) => event.currentTarget.select()}
		/>
	</Field>
	<Button type="button" onclick={copy}>Copy</Button>
	<p class="text-sm text-muted-foreground" role="status">
		{#if copied === 'done'}Copied.{:else if copied === 'failed'}Could not copy. Select the link in
			the field and copy it.{/if}
	</p>
</AuthCard>
