import { describe, expect, it } from 'vitest';
import { connectProject, testApp, type TestApp } from '../testing/app.ts';
import { execute } from './execute.ts';
import { operationsByName } from './operations/index.ts';

const run = (app: TestApp, input: object) =>
	execute(app, operationsByName.get('pull_project_tickets')!, input, { actor: 'Nick' });

describe('pull_project_tickets', () => {
	it('starts a pull and returns the running status', async () => {
		const { app } = await testApp({ GITHUB_TOKEN: 'secret' });
		await app.projects.create({ key: 'SHOP', name: 'Shop' }, 'test');
		const connection = await connectProject(app, 'SHOP', 'github', { repo: 'acme/shop' });
		await app.connections.setProjectTicketing('SHOP', { connectionId: connection.id }, 'test');
		await app.epics.create(
			'SHOP',
			{ title: 'E', tasks: [{ title: 'T', externalRef: { provider: 'github', key: '#7' } }] },
			'test'
		);
		expect(await run(app, { project: 'SHOP' })).toMatchObject({ running: true });
		await app.ticketPull.idle();
		expect((await app.ticketPull.status('SHOP')).running).toBe(false);
	});

	it('answers 409 for a project that cannot pull', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'SHOP', name: 'Shop' }, 'test');
		await expect(run(app, { project: 'SHOP' })).rejects.toMatchObject({
			status: 409,
			body: { error: { code: 'conflict' } }
		});
	});

	it('is hidden from the default MCP tool list', () => {
		expect(operationsByName.get('pull_project_tickets')!.mcp?.hidden).toBe(true);
	});
});
