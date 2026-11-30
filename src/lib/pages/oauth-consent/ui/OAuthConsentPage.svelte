<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';

	interface Props {
		data:
			| { problem: string }
			| {
					problem: null;
					clientName: string;
					redirectHost: string;
					localhostOnly: boolean;
					userName: string;
					request: {
						clientId: string;
						redirectUri: string;
						state: string | null;
						codeChallenge: string;
						resource: string;
					};
			  };
		form?: { problem?: string } | null;
	}

	let { data, form }: Props = $props();
</script>

{#if data.problem !== null}
	<AuthCard title="Cannot connect this application" description={data.problem}>
		<p class="text-sm text-muted-foreground">Go back to the application and start again.</p>
	</AuthCard>
{:else}
	<AuthCard
		title="Connect {data.clientName}?"
		description="It will use Briefline as {data.userName}, with full access to all your teams' projects."
	>
		<dl class="grid gap-1 text-sm">
			<dt class="text-muted-foreground">After you decide, you are sent to</dt>
			<dd class="font-mono break-all" data-testid="redirect-host">{data.redirectHost}</dd>
		</dl>
		{#if data.localhostOnly}
			<p class="rounded-md border border-warning/40 p-3 text-sm" role="note">
				This address is on your own computer. Only continue if you started this application
				yourself.
			</p>
		{/if}
		{#if form?.problem}<p class="text-sm text-danger" role="alert">{form.problem}</p>{/if}
		<form method="POST" class="grid grid-cols-2 gap-2">
			<input type="hidden" name="client_id" value={data.request.clientId} />
			<input type="hidden" name="redirect_uri" value={data.request.redirectUri} />
			<input type="hidden" name="state" value={data.request.state ?? ''} />
			<input type="hidden" name="code_challenge" value={data.request.codeChallenge} />
			<input type="hidden" name="code_challenge_method" value="S256" />
			<input type="hidden" name="response_type" value="code" />
			<input type="hidden" name="resource" value={data.request.resource} />
			<Button type="submit" variant="outline" formaction="?/deny">Deny</Button>
			<Button type="submit" formaction="?/approve">Approve</Button>
		</form>
	</AuthCard>
{/if}
