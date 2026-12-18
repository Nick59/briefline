import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import {
	epicDetailResult,
	epicSummaryResult,
	projectDetailResult,
	projectListResult,
	projectSummaryResult,
	taskDetailResult
} from '#lib/shared/domain/schemas.ts';
import type {
	EpicDetail,
	EpicSummary,
	ProjectSummary,
	TaskDetail
} from '#lib/shared/domain/types.ts';
import { testApp } from '../testing/app.ts';
import { handleMcp } from './handler.ts';

// Compile-time only: `pnpm check` fails when a schema drifts from its interface. Both directions of
// toExtend, because toEqualTypeOf tells the intersection in SpecSummary apart from the same flat object.
type Out<S extends z.ZodType> = z.output<S>;
expectTypeOf<Out<typeof projectSummaryResult>>().toExtend<ProjectSummary>();
expectTypeOf<ProjectSummary>().toExtend<Out<typeof projectSummaryResult>>();
expectTypeOf<Out<typeof epicSummaryResult>>().toExtend<EpicSummary>();
expectTypeOf<EpicSummary>().toExtend<Out<typeof epicSummaryResult>>();
expectTypeOf<Out<typeof epicDetailResult>>().toExtend<EpicDetail>();
expectTypeOf<EpicDetail>().toExtend<Out<typeof epicDetailResult>>();
expectTypeOf<Out<typeof taskDetailResult>>().toExtend<TaskDetail>();
expectTypeOf<TaskDetail>().toExtend<Out<typeof taskDetailResult>>();

describe('result schemas', () => {
	it('describe real results field for field', async () => {
		const { app } = await testApp();
		const call = async (name: string, args: object = {}) =>
			(
				(await handleMcp(
					app,
					{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
					'claude'
				)) as { result: { structuredContent: Record<string, unknown> } }
			).result.structuredContent;
		// zod strips unknown keys, so a field missing from a schema shows up as a difference.
		const exact = (schema: z.ZodType, value: unknown) => expect(schema.parse(value)).toEqual(value);

		await app.projects.create({ key: 'AI', name: 'Agents' }, 'seed');
		await app.specs.createForProject('AI', { title: 'Conventions', content: 'Body' }, 'seed');
		const epic = await app.epics.create(
			'AI',
			{
				title: 'E',
				externalRef: { provider: 'github', key: '1', url: 'https://example.test/1' },
				specs: [{ title: 'Plan', content: 'Body', brief: undefined }]
			},
			'seed'
		);
		const [open, answered] = await app.questions.add(
			epic.key,
			{ questions: [{ question: 'Which one?', options: ['a', 'b'] }, { question: 'Why?' }] },
			'seed'
		);
		await app.questions.reply(open.id, { body: 'Think of x' }, 'seed');
		await app.questions.answer(answered.id, { answer: 'Because' }, 'seed');
		const task = await app.tasks.create(
			epic.key,
			{ title: 'T', externalRef: { provider: 'github', key: '2', url: null } },
			'seed'
		);
		const blocked = await app.tasks.create(epic.key, { title: 'B' }, 'seed');
		const cancelled = await app.tasks.create(epic.key, { title: 'C' }, 'seed');
		await app.comments.add(task.key, { body: 'Note' }, 'seed');
		await app.tasks.block(blocked.key, { reason: 'Waiting' }, 'seed');
		await app.tasks.cancel(cancelled.key, {}, 'seed');

		exact(projectListResult, (await call('list_projects')).items);
		for (const args of [{}, { ready: true }, { archived: true }])
			exact(projectDetailResult, await call('get_project', { project: 'AI', ...args }));
		exact(epicDetailResult, await call('get_epic', { epic: epic.key }));
		for (const key of [task.key, blocked.key, cancelled.key])
			exact(taskDetailResult, await call('get_task', { task: key }));
	});
});
