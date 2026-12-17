import { describe, expect, it } from 'vitest';
import { testApp } from '../testing/app.ts';
import { compactSchema, handleMcp } from './handler.ts';

describe('compactSchema', () => {
	it('drops descriptions inside array items but keeps the field structure', () => {
		const item = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
		const compact = compactSchema({
			type: 'object',
			properties: {
				tasks: {
					description: 'Ordered tasks',
					type: 'array',
					items: {
						...item,
						properties: { title: { type: 'string', description: 'Title' } },
						description: 'A task'
					}
				}
			}
		});
		expect(compact).toEqual({
			type: 'object',
			properties: { tasks: { description: 'Ordered tasks', type: 'array', items: item } }
		});
	});
});

describe('save_project tool', () => {
	it('creates without `project` and updates with it', async () => {
		const { app } = await testApp();
		const save = async (args: Record<string, unknown>) =>
			(
				(await handleMcp(
					app,
					{
						jsonrpc: '2.0',
						id: 1,
						method: 'tools/call',
						params: { name: 'save_project', arguments: args }
					},
					'claude'
				)) as { result: { isError?: boolean; structuredContent: Record<string, unknown> } }
			).result;
		expect((await save({ key: 'SV', name: 'Saved' })).structuredContent.key).toBe('SV');
		expect((await save({ project: 'SV', name: 'Renamed' })).structuredContent).toMatchObject({
			key: 'SV',
			name: 'Renamed'
		});
		expect((await save({ project: 'SV', key: 'XX' })).isError).toBe(true);
		expect((await save({ name: 'No key' })).isError).toBe(true);
	});
});
