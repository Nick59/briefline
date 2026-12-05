import { invalidateAll } from '$app/navigation';

export async function revokeGrant(grantId: string) {
	const body = new FormData();
	body.set('grant', grantId);
	await fetch('?/revoke', { method: 'POST', body });
	await invalidateAll();
}
