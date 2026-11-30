<script lang="ts">
	import { Button } from '#lib/shared/ui/primitives/button/index.js';
	import { AuthCard } from '#lib/shared/ui/auth-card/index.ts';
</script>

<AuthCard title="Confirm your email" description="One click and your account is ready.">
	<form method="POST">
		<Button type="submit" class="w-full">Confirm email address</Button>
	</form>
</AuthCard>
