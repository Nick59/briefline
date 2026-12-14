import { describe, expect, it } from 'vitest';
import { connectProject, testApp } from '../../testing/app.ts';

describe('ticketUrl', () => {
	it('drops a template result or stored url that is not http or https', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
		await connectProject(app, 'PMA', 'webhook', {
			url: 'https://hook.test/in',
			ticketUrlTemplate: 'javascript:alert({key})'
		});
		const project = await app.projects.get('PMA');
		const ref = { provider: 'webhook', key: 'K-1', url: null };
		expect(await app.ticketing.ticketUrl(project, ref)).toBeNull();
		expect(
			await app.ticketing.ticketUrl(project, { ...ref, url: 'javascript:alert(1)' })
		).toBeNull();
		expect(await app.ticketing.ticketUrl(project, { ...ref, url: 'https://t.test/K-1' })).toBe(
			'https://t.test/K-1'
		);
	});
});
