import { apiRoutes } from '#lib/shared/domain/api-routes.ts';
import { describe, expect, it } from 'vitest';
import { newTeammate, testApp, type TestApp } from '../testing/app.ts';
import { currentViewer, runAs } from '../core/viewer.ts';
import { compactSchema, handleMcp } from '../mcp/handler.ts';
import { matchRoute } from './router.ts';
import { buildOpenApi } from './openapi.ts';
import { operations, operationsByName } from './operations/index.ts';
import { execute } from './execute.ts';
import { one } from '../db/connection.ts';

describe('router', () => {
	it('implements every dashboard route exactly once', () => {
		expect(operations.map((op) => op.name).sort()).toEqual(Object.keys(apiRoutes).sort());
	});

	it('matches operations and reports allowed methods', () => {
		const match = matchRoute('PUT', '/tasks/PMA-1/stages/dev');
		expect(match && 'op' in match && [match.op.name, match.params]).toEqual([
			'set_task_stage_status',
			{ task: 'PMA-1', stage: 'dev' }
		]);
		expect(matchRoute('POST', '/tasks/PMA-1')).toEqual({ allowed: ['GET', 'PATCH', 'DELETE'] });
		expect(matchRoute('GET', '/nothing')).toBeNull();
	});
});

describe('openapi', () => {
	it('documents every operation', () => {
		const spec = buildOpenApi('http://localhost');
		const ids = Object.values(spec.paths).flatMap((methods) =>
			Object.values(methods).map((m) => (m as { operationId: string }).operationId)
		);
		expect(ids.sort()).toEqual(operations.map((o) => o.name).sort());
	});

	it('describes the success response of operations with an output schema', () => {
		const { paths } = buildOpenApi('http://localhost') as {
			paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
		};
		const schemaOf = (path: string) =>
			(paths[path].get.responses['200'] as { content: Record<string, { schema?: object }> })
				.content['application/json'].schema;
		expect(schemaOf('/api/v1/tasks/{task}')).toMatchObject({ type: 'object' });
		expect(schemaOf('/api/v1/projects')).toMatchObject({ type: 'array' });
		expect(schemaOf('/api/v1/agents')).toBeUndefined();
	});
});

// Loose shape for asserting on JSON-RPC replies.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type McpReply = Record<string, any>;

describe('mcp', () => {
	const call = async (
		app: TestApp,
		method: string,
		params?: object,
		id: number | undefined = 1,
		options?: { allTools?: boolean }
	) =>
		(await handleMcp(
			app,
			{ jsonrpc: '2.0', id, method, params },
			'claude',
			options
		)) as Promise<McpReply>;

	it('initializes with instructions and lists every operation as a tool', async () => {
		const { app } = await testApp();
		const init = await call(app, 'initialize', { protocolVersion: '2025-06-18' });
		expect(init.result.protocolVersion).toBe('2025-06-18');
		expect(init.result.instructions).toContain('set_task_stage_status');
		const list = await call(app, 'tools/list', undefined, 1, { allTools: true });
		expect(list.result.tools).toHaveLength(operations.filter((op) => !op.mcp?.excluded).length);
		expect(
			list.result.tools.find((t: { name: string }) => t.name === 'create_epic').inputSchema
				.properties.tasks
		).toBeDefined();
	});

	describe('tool list', () => {
		type Tool = { name: string; description: string; inputSchema: object; outputSchema?: object };
		const list = async (allTools?: boolean) => {
			const { app } = await testApp();
			return (await call(app, 'tools/list', undefined, 1, { allTools })).result.tools as Tool[];
		};

		it('hides setup tools unless the client asks for all of them', async () => {
			const names = (await list()).map((t) => t.name);
			expect(names).toContain('get_epic');
			expect(names).not.toContain('create_ticketing_connection');
			const all = (await list(true)).map((t) => t.name);
			expect(all).toContain('create_ticketing_connection');
			expect(all).toHaveLength(operations.filter((op) => !op.mcp?.excluded).length);
		});

		it('lists configure_team_ticketing nowhere and refuses to call it', async () => {
			const { app } = await testApp();
			for (const allTools of [false, true])
				expect((await list(allTools)).map((t) => t.name)).not.toContain('configure_team_ticketing');
			const result = await call(app, 'tools/call', {
				name: 'configure_team_ticketing',
				arguments: { team: 'X', connectionId: 'Y' }
			});
			expect(result.error).toBeDefined();
			expect(operationsByName.has('configure_team_ticketing')).toBe(true);
		});

		it('keeps hidden tools callable', async () => {
			const { app } = await testApp();
			const result = (
				await call(app, 'tools/call', { name: 'list_ticketing_connections', arguments: {} })
			).result;
			expect(result.isError).toBeUndefined();
		});

		it('describes tools without titles or REST lines', async () => {
			for (const tool of await list(true)) {
				expect(tool).not.toHaveProperty('title');
				expect(tool.description).not.toContain('REST:');
			}
		});

		it('compacts schemas but keeps property names', () => {
			const compact = compactSchema({
				$schema: 'x',
				type: 'object',
				properties: {
					format: { type: 'string', format: 'uri', maxLength: 10, minLength: 1 },
					count: {
						type: 'integer',
						minimum: -Number.MAX_SAFE_INTEGER,
						maximum: Number.MAX_SAFE_INTEGER
					},
					limit: { type: 'integer', minimum: 1, maximum: 100 }
				},
				required: ['format']
			});
			expect(compact).toEqual({
				type: 'object',
				properties: {
					format: { type: 'string' },
					count: { type: 'integer' },
					limit: { type: 'integer', minimum: 1, maximum: 100 }
				},
				required: ['format']
			});
		});

		it('emits no maxLength anywhere', async () => {
			expect(JSON.stringify(await list(true))).not.toContain('maxLength');
		});

		it('stays within the size budget', async () => {
			const tools = (await list()).map(({ outputSchema: _, ...tool }) => tool);
			expect(JSON.stringify(tools).length, 'tools/list grew past budget').toBeLessThan(31000);
			const outputs = (await list()).map((tool) => tool.outputSchema);
			expect(JSON.stringify(outputs).length, 'output schemas grew past budget').toBeLessThan(18500);
		});

		it('declares an output schema only on the four planning reads', async () => {
			const withOutput = (await list(true)).filter((tool) => tool.outputSchema);
			expect(withOutput.map((tool) => tool.name).sort()).toEqual([
				'get_epic',
				'get_project',
				'get_task',
				'list_projects'
			]);
			for (const tool of withOutput) expect(tool.outputSchema).toMatchObject({ type: 'object' });
			expect(withOutput.find((t) => t.name === 'list_projects')?.outputSchema).toMatchObject({
				properties: { items: { type: 'array' }, meanwhile: { type: 'object' } },
				required: ['items']
			});
		});
	});

	it('runs tools and reports domain errors as tool errors', async () => {
		const { app } = await testApp();
		const created = await call(app, 'tools/call', {
			name: 'save_project',
			arguments: { key: 'AI', name: 'Agents' }
		});
		expect(created.result.structuredContent.key).toBe('AI');
		expect((await app.activity.forProject('AI')).items[0].actor).toBe('claude');

		const missing = await call(app, 'tools/call', {
			name: 'get_epic',
			arguments: { epic: 'AI-E9' }
		});
		expect(missing.result).toMatchObject({
			isError: true,
			content: [{ text: "Epic 'AI-E9' was not found" }]
		});

		const unknown = await call(app, 'tools/call', { name: 'nope' });
		expect(unknown.error.code).toBe(-32602);
	});

	it('requires the agent to write the human brief over MCP only', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'BR', name: 'Briefs' }, 'test');
		await app.epics.create('BR', { title: 'E' }, 'test');
		const brief = {
			summary: 'Checkout gets faster.',
			whyItMatters: 'Fewer abandoned carts.',
			whatChanges: ['Pages load sooner'],
			acceptance: [],
			risks: [],
			openQuestions: [],
			glossary: [],
			effort: 'M',
			readingMinutes: 1
		};
		const tool = (name: string, args: object) =>
			call(app, 'tools/call', { name, arguments: args }).then((r) => r.result);

		const tools = (await call(app, 'tools/list')).result.tools as {
			name: string;
			inputSchema: { required?: string[] };
		}[];
		expect(tools.find((t) => t.name === 'add_spec')?.inputSchema.required).toContain('brief');

		const missing = await tool('add_spec', {
			epic: 'BR-E1',
			title: 'Plan',
			content: '# Plan'
		});
		expect(missing.isError).toBe(true);
		expect(missing.content[0].text).toContain('brief is required');

		const created = await tool('add_spec', {
			epic: 'BR-E1',
			title: 'Plan',
			content: '# Plan',
			brief
		});
		expect(created.structuredContent.brief).toMatchObject({ source: 'agent:claude', effort: 'M' });
		const id = created.structuredContent.id as string;

		const noBrief = await tool('update_spec', { spec: id, content: '# Plan v2' });
		expect(noBrief.isError).toBe(true);
		const titleOnly = await tool('update_spec', { spec: id, title: 'Renamed' });
		expect(titleOnly.isError).toBeUndefined();
		expect(titleOnly.structuredContent.brief.summary).toBe(brief.summary);
		const rewritten = await tool('update_spec', {
			spec: id,
			content: '# Plan v2',
			brief: { ...brief, summary: 'Checkout is much faster.' }
		});
		expect(rewritten.structuredContent.brief.summary).toBe('Checkout is much faster.');

		const set = await tool('update_spec', { spec: id, brief: { ...brief, effort: 'L' } });
		expect(set.structuredContent).toMatchObject({ content: '# Plan v2', brief: { effort: 'L' } });
		const invalid = await tool('update_spec', { spec: id, brief: { ...brief, effort: 'HUGE' } });
		expect(invalid.isError).toBe(true);

		const epicPlan = await tool('create_epic', {
			project: 'BR',
			title: 'Planned',
			specs: [{ title: 'S', content: 'x' }]
		});
		expect(epicPlan.isError).toBe(true);

		const http = async (name: string, input: object) =>
			(await execute(app, operationsByName.get(name)!, input, { actor: 'dashboard' })) as Promise<{
				brief: unknown;
			}>;
		const plain = await http('add_spec', { epic: 'BR-E1', title: 'Human', content: 'text' });
		expect(plain.brief).toBeNull();
		await expect(http('update_spec', { spec: id, content: 'edited' })).resolves.toMatchObject({
			brief: null
		});
		await expect(http('update_spec', { spec: id, brief })).resolves.toMatchObject({
			brief: { summary: brief.summary }
		});
	});

	it('answers notifications with nothing and supports batches', async () => {
		const { app } = await testApp();
		expect(await call(app, 'notifications/initialized', undefined, undefined)).toBeNull();
		const batch = await handleMcp(
			app,
			[{ jsonrpc: '2.0', id: 1, method: 'ping' }, { bad: true }],
			'x'
		);
		expect(batch).toEqual([
			{ jsonrpc: '2.0', id: 1, result: {} },
			{ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } }
		]);
	});
});

describe('project specs', () => {
	const brief = {
		summary: 'Conventions are written down.',
		whyItMatters: 'Agents follow them.',
		whatChanges: [],
		acceptance: [],
		risks: [],
		openQuestions: [],
		glossary: [],
		effort: 'S',
		readingMinutes: 1
	};
	const run = async (app: TestApp, name: string, input: object) =>
		(await execute(app, operationsByName.get(name)!, input, { actor: 'dashboard' })) as Promise<
			Record<string, unknown> & { id: string }
		>;

	it('creates project specs and includes them in get_project', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		const created = await run(app, 'add_spec', {
			project: 'SHOP',
			title: 'Conventions',
			content: '# Rules'
		});
		expect(created).toMatchObject({ epicId: null, taskId: null, viewedAt: null });
		const project = await run(app, 'get_project', { project: 'SHOP' });
		const specs = project.specs as { id: string }[];
		expect(specs.map((s) => s.id)).toEqual([created.id]);
		expect(specs[0]).not.toHaveProperty('content');
		expect(
			(await app.activity.forProject('SHOP')).items.find((item) => item.action === 'spec.created')
		).toMatchObject({ epicId: null });
	});

	it('does not leak project specs into epics', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await app.epics.create('SHOP', { title: 'E' }, 'test');
		await run(app, 'add_spec', { project: 'SHOP', title: 'P', content: 'x' });
		expect(await app.specs.listForEpic('SHOP-E1', true)).toEqual([]);
	});

	it('updates, translates and deletes a project spec', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		const { id } = await run(app, 'add_spec', {
			project: 'SHOP',
			title: 'Arch',
			content: '# Arch'
		});
		await expect(
			run(app, 'update_spec', { spec: id, title: 'Architecture' })
		).resolves.toMatchObject({ title: 'Architecture' });
		await expect(run(app, 'update_spec', { spec: id, brief })).resolves.toMatchObject({
			brief: { summary: brief.summary }
		});
		const translated = await run(app, 'translate_spec', { spec: id, engine: 'heuristic' });
		expect(translated.brief).not.toBeNull();
		await run(app, 'delete_spec', { spec: id });
		await expect(run(app, 'get_project', { project: 'SHOP' })).resolves.toMatchObject({
			specs: []
		});
	});

	it('removes project specs with the project', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await run(app, 'add_spec', { project: 'SHOP', title: 'P', content: 'x' });
		await app.projects.delete('SHOP');
		expect(await one(app.db, 'SELECT COUNT(*) AS n FROM specs')).toEqual({ n: 0 });
	});

	it('requires a brief over MCP', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		const tool = async (args: object) =>
			(await handleMcp(
				app,
				{
					jsonrpc: '2.0',
					id: 1,
					method: 'tools/call',
					params: { name: 'add_spec', arguments: args }
				},
				'claude'
			)) as Promise<McpReply>;
		const list = (await handleMcp(
			app,
			{ jsonrpc: '2.0', id: 1, method: 'tools/list' },
			'x'
		)) as McpReply;
		expect(
			list.result.tools.find((t: { name: string }) => t.name === 'add_spec').inputSchema.required
		).toContain('brief');
		const missing = (await tool({ project: 'SHOP', title: 'P', content: 'x' })).result;
		expect(missing.isError).toBe(true);
		const ok = (await tool({ project: 'SHOP', title: 'P', content: 'x', brief })).result;
		expect(ok.isError).toBeUndefined();
		expect(ok.structuredContent.brief).toMatchObject({ source: 'agent:claude' });
	});
});

describe('viewed specs', () => {
	const setup = async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		const spec = await app.specs.createForProject('SHOP', { title: 'S', content: 'one' }, 'test');
		return { app, id: spec.id };
	};
	const brief = {
		summary: 's',
		whyItMatters: 'w',
		whatChanges: [],
		acceptance: [],
		risks: [],
		openQuestions: [],
		glossary: [],
		effort: 'S' as const,
		readingMinutes: 1
	};

	it('is marked by opening in the dashboard, not by API reads', async () => {
		const { app, id } = await setup();
		const get = async () =>
			(await execute(
				app,
				operationsByName.get('get_spec')!,
				{ spec: id },
				{ actor: 'claude' }
			)) as Promise<{
				viewedAt: string | null;
			}>;
		expect((await get()).viewedAt).toBeNull();
		expect((await app.specs.listForProject('SHOP'))[0].viewedAt).toBeNull();
		const before = (await app.activity.forProject('SHOP')).total;
		await app.specs.markViewed(id);
		expect((await get()).viewedAt).not.toBeNull();
		expect((await app.specs.listForProject('SHOP'))[0].viewedAt).not.toBeNull();
		expect((await app.activity.forProject('SHOP')).total).toBe(before);
	});

	it('resets when the content changes but not for brief-only changes', async () => {
		const { app, id } = await setup();
		await app.specs.markViewed(id);
		await app.specs.update(id, { brief }, 'claude');
		expect((await app.specs.get(id)).viewedAt).not.toBeNull();
		await app.specs.update(id, { title: 'Renamed' }, 'claude');
		expect((await app.specs.get(id)).viewedAt).not.toBeNull();
		await app.specs.update(id, { content: 'two' }, 'claude');
		expect((await app.specs.get(id)).viewedAt).toBeNull();
	});

	it('keeps the viewed state when a brief is translated', async () => {
		const { app, id } = await setup();
		await app.specs.markViewed(id);
		await app.specs.translate(id, 'dashboard', 'heuristic');
		expect((await app.specs.get(id)).viewedAt).not.toBeNull();
	});
});

describe('epic questions', () => {
	const setup = async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await app.epics.create(
			'SHOP',
			{ title: 'Checkout', tasks: [{ title: 'One' }, { title: 'Two' }] },
			'test'
		);
		await app.epics.approveSpecs('SHOP-E1', 'dashboard');
		return app;
	};
	type App = Awaited<ReturnType<typeof setup>>;
	const run = async (app: App, name: string, input: object, actor = 'dashboard') =>
		(await execute(app, operationsByName.get(name)!, input, { actor })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
	const ask = async (app: App, ...questions: string[]) =>
		(await run(
			app,
			'add_epic_questions',
			{ epic: 'SHOP-E1', questions: questions.map((question) => ({ question })) },
			'claude'
		)) as Promise<{ id: string }[]>;
	const start = (app: App, task = 'SHOP-1') =>
		run(app, 'set_task_stage_status', { task, stage: 'dev', status: 'in_progress' });

	it('adds, lists, filters and returns questions with the epic', async () => {
		const app = await setup();
		const [first] = await run(
			app,
			'add_epic_questions',
			{
				epic: 'shop-e1',
				questions: [
					{ question: 'Which **provider**?', context: 'Billing', options: ['Stripe', 'Adyen'] },
					{ question: 'Guest checkout?' }
				]
			},
			'claude'
		);
		expect(first).toMatchObject({
			status: 'open',
			context: 'Billing',
			options: ['Stripe', 'Adyen'],
			askedBy: { user: { name: 'Tester' }, agent: null, source: null },
			answer: null
		});
		const all = (await run(app, 'get_epic', { epic: 'SHOP-E1' })).questions;
		expect(all.map((q: { position: number }) => q.position)).toEqual([0, 1]);
		expect(all[1]).toMatchObject({ context: null, options: [] });
		await run(app, 'update_question', { question: all[1].id, status: 'ignored' });
		const open = (await run(app, 'get_epic', { epic: 'SHOP-E1' })).questions.filter(
			(q: { status: string }) => q.status === 'open'
		);
		expect(open).toHaveLength(1);
		const epic = await run(app, 'get_epic', { epic: 'SHOP-E1' });
		expect(epic.questions).toHaveLength(2);
		expect(epic.openQuestions).toBe(1);
		expect(epic.questionCount).toBe(2);
		const openIn = async () => {
			const project = await run(app, 'get_project', { project: 'SHOP' });
			const found = project.epics.find((e: { key: string }) => e.key === 'SHOP-E1');
			expect(found.questionCount).toBe(2);
			return found.openQuestions;
		};
		expect(await openIn()).toBe(1);
		await run(app, 'update_question', { question: open[0].id, answer: 'Stripe' });
		expect(await openIn()).toBe(0);
		await expect(
			run(app, 'add_epic_questions', { epic: 'SHOP-E1', questions: [] })
		).rejects.toThrow();
	});

	it('lists a short question message with the question id in activity', async () => {
		const app = await setup();
		const [q] = await ask(app, '**Which** database should we use?');
		await run(app, 'update_question', { question: q.id, answer: 'Postgres' }, 'nick');
		const { items } = await app.activity.list({});
		const answered = items.find((i) => i.action === 'question.answered')!;
		expect(answered.message).toBe('Answered \u201cWhich database should we use?\u201d: Postgres');
		expect(answered.data.questionId).toBe(q.id);
		const added = items.find((i) => i.action === 'question.added')!;
		expect(added.message).toBe('Added thread \u201cWhich database should we use?\u201d on SHOP-E1');
	});

	it('answers, ignores, reopens, updates and deletes', async () => {
		const app = await setup();
		const [q] = await ask(app, 'Which?');
		const answered = await run(
			app,
			'update_question',
			{ question: q.id, answer: 'Stripe' },
			'nick'
		);
		expect(answered).toMatchObject({
			status: 'answered',
			answer: 'Stripe',
			answeredBy: { user: { name: 'Tester' }, agent: null, source: null }
		});
		expect(answered.answeredAt).not.toBeNull();
		await expect(run(app, 'update_question', { question: q.id, answer: '  ' })).rejects.toThrow();
		const ignored = await run(app, 'update_question', { question: q.id, status: 'ignored' });
		expect(ignored).toMatchObject({ status: 'ignored', answer: null });
		const reopened = await run(app, 'update_question', { question: q.id, status: 'open' });
		expect(reopened).toMatchObject({
			status: 'open',
			answer: null,
			answeredBy: null,
			answeredAt: null
		});
		const updated = await run(app, 'update_question', {
			question: q.id,
			context: 'More',
			options: ['A']
		});
		expect(updated).toMatchObject({ question: 'Which?', context: 'More', options: ['A'] });
		await run(app, 'delete_question', { question: q.id });
		await expect(run(app, 'delete_question', { question: q.id })).rejects.toMatchObject({
			status: 404
		});
	});

	it('replies in a thread without changing its status', async () => {
		const app = await setup();
		const [q] = await ask(app, 'Which?');
		const first = await run(app, 'reply_to_question', { question: q.id, body: 'More **detail**' });
		expect(first).toMatchObject({
			questionId: q.id,
			author: { user: { name: 'Tester' }, agent: null, source: null },
			body: 'More **detail**'
		});
		await run(app, 'update_question', { question: q.id, answer: 'Stripe' }, 'nick');
		await run(app, 'reply_to_question', { question: q.id, body: 'Noted' }, 'claude');
		const epic = await run(app, 'get_epic', { epic: 'SHOP-E1' });
		const [listed] = epic.questions;
		expect(listed.status).toBe('answered');
		expect(
			listed.messages.map((m: { author: { user: { name: string } } }) => m.author.user.name)
		).toEqual(['Tester', 'Tester']);
		expect((await app.questions.get(q.id)).messages).toHaveLength(2);

		const { items } = await app.activity.list({});
		const replied = items.find((i) => i.action === 'question.replied')!;
		expect(replied.message).toBe('Replied in thread \u201cWhich?\u201d');
		expect(replied.data).toMatchObject({ questionId: q.id, body: 'Noted' });

		await expect(run(app, 'reply_to_question', { question: q.id, body: '  ' })).rejects.toThrow();
		await expect(
			run(app, 'reply_to_question', { question: 'missing', body: 'x' })
		).rejects.toMatchObject({ status: 404 });
	});

	it('replies over MCP', async () => {
		const app = await setup();
		const [q] = await ask(app, 'Which?');
		const reply = (await handleMcp(
			app,
			{
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: { name: 'reply_to_question', arguments: { question: q.id, body: 'From agent' } }
			},
			'claude'
		)) as McpReply;
		expect(reply.result.structuredContent).toMatchObject({
			author: { user: { name: 'Tester' }, agent: null, source: null },
			body: 'From agent'
		});
		expect((await app.questions.get(q.id)).messages).toHaveLength(1);
	});

	it('refuses to start a task while questions are open', async () => {
		const app = await setup();
		const [a, b] = await ask(app, 'One?', 'Two?');
		const blocked = await start(app).catch((e) => e);
		expect(blocked).toMatchObject({
			status: 409,
			body: {
				error: {
					code: 'open_questions',
					message:
						'Epic SHOP-E1 has 2 open questions. Answer or ignore them before starting a task (get_epic).'
				}
			}
		});
		await expect(
			run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'done' })
		).rejects.toMatchObject({ status: 409 });
		await expect(
			run(app, 'move_task', { task: 'SHOP-1', stage: 'dev', status: 'in_progress' })
		).rejects.toMatchObject({ status: 409, body: { error: { code: 'open_questions' } } });
		await expect(
			run(app, 'update_task', { task: 'SHOP-1', stages: { test: 'in_progress' } })
		).rejects.toMatchObject({ status: 409 });
		expect((await app.tasks.get('SHOP-1')).stages.dev).toBe('todo');
		await run(app, 'move_task', { task: 'SHOP-1', beforeTask: null });

		await run(app, 'update_question', { question: a.id, answer: 'x' });
		await expect(start(app)).rejects.toThrow('has 1 open question.');
		await run(app, 'update_question', { question: b.id, status: 'ignored' });
		await expect(start(app)).resolves.toMatchObject({ stages: { dev: 'in_progress' } });
	});

	it('lets started work continue and allows moving back to todo', async () => {
		const app = await setup();
		await start(app);
		await ask(app, 'Late question?');
		await expect(
			run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'done' })
		).resolves.toMatchObject({ stages: { dev: 'done' } });
		await expect(
			run(app, 'move_task', { task: 'SHOP-1', stage: 'dev', status: 'in_progress' })
		).resolves.toBeDefined();
		await expect(
			run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'todo' })
		).resolves.toBeDefined();
		await expect(start(app, 'SHOP-2')).rejects.toMatchObject({ status: 409 });
	});

	it('blocks over MCP and reports the message as a tool error', async () => {
		const app = await setup();
		await ask(app, 'Which?');
		const reply = (await handleMcp(
			app,
			{
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: {
					name: 'set_task_stage_status',
					arguments: { task: 'SHOP-1', stage: 'dev', status: 'in_progress' }
				}
			},
			'claude'
		)) as McpReply;
		expect(reply.result.isError).toBe(true);
		expect(reply.result.content[0].text).toContain('has 1 open question');
		const init = (await handleMcp(
			app,
			{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
			'x'
		)) as McpReply;
		expect(init.result.instructions).toContain('add_epic_questions');
	});

	it('is removed with the epic', async () => {
		const app = await setup();
		await ask(app, 'Which?');
		await app.epics.delete('SHOP-E1', 'test');
		expect(await one(app.db, 'SELECT COUNT(*) AS n FROM epic_questions')).toEqual({ n: 0 });
	});

	it('logs who asked, edited, answered, ignored, reopened and deleted', async () => {
		const app = await setup();
		const [a, b] = await ask(app, 'Which?', 'Why?');
		await run(app, 'update_question', { question: a.id, context: 'More' }, 'nick');
		await run(app, 'update_question', { question: a.id, answer: 'x' }, 'nick');
		await run(app, 'update_question', { question: b.id, status: 'ignored' }, 'nick');
		await run(app, 'update_question', { question: b.id, status: 'open' }, 'nick');
		await run(app, 'delete_question', { question: b.id }, 'nick');
		const entries = (await app.activity.forEpic('SHOP-E1')).items
			.filter((i) => i.action.startsWith('question.'))
			.map((i) => [i.action, i.actor, i.message] as string[])
			.sort((x, y) => x[0].localeCompare(y[0]));
		expect(entries).toEqual([
			['question.added', 'claude', 'Added 2 threads on SHOP-E1: \u201cWhich?\u201d +1 more'],
			['question.answered', 'nick', 'Answered \u201cWhich?\u201d: x'],
			['question.deleted', 'nick', 'Deleted \u201cWhy?\u201d'],
			['question.ignored', 'nick', 'Ignored \u201cWhy?\u201d'],
			['question.reopened', 'nick', 'Reopened \u201cWhy?\u201d'],
			['question.updated', 'nick', 'Edited \u201cWhich?\u201d']
		]);
	});
});

describe('project order', () => {
	const run = async (app: TestApp, name: string, input: object) =>
		(await execute(app, operationsByName.get(name)!, input, { actor: 'dashboard' })) as Promise<
			Record<string, unknown>
		>;
	const keys = async (app: TestApp) =>
		((await run(app, 'list_projects', {})) as unknown as { key: string }[]).map((p) => p.key);
	async function setup() {
		const { app } = await testApp();
		for (const key of ['AAA', 'BBB', 'CCC', 'DDD'])
			await app.projects.create({ key, name: key }, 'test');
		return app;
	}

	it('puts new projects last', async () => {
		const app = await setup();
		expect(await keys(app)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
		await app.projects.create({ key: 'ABB', name: 'Abb' }, 'test');
		expect(await keys(app)).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'ABB']);
	});

	it('moves a project before another one, by key or id, and reflects it in list_projects', async () => {
		const app = await setup();
		await run(app, 'move_project', { project: 'DDD', beforeProject: 'BBB' });
		expect(await keys(app)).toEqual(['AAA', 'DDD', 'BBB', 'CCC']);
		await run(app, 'move_project', {
			project: 'AAA',
			beforeProject: (await app.projects.get('CCC')).id
		});
		expect(await keys(app)).toEqual(['DDD', 'BBB', 'AAA', 'CCC']);
		expect(await run(app, 'move_project', { project: 'bbb', beforeProject: 'DDD' })).toMatchObject({
			key: 'BBB',
			position: 0
		});
	});

	it('moves a project last with null or no target', async () => {
		const app = await setup();
		await run(app, 'move_project', { project: 'AAA', beforeProject: null });
		expect(await keys(app)).toEqual(['BBB', 'CCC', 'DDD', 'AAA']);
		await run(app, 'move_project', { project: 'BBB' });
		expect(await keys(app)).toEqual(['CCC', 'DDD', 'AAA', 'BBB']);
	});

	it('leaves the order alone when moving before itself', async () => {
		const app = await setup();
		await run(app, 'move_project', { project: 'BBB', beforeProject: 'BBB' });
		expect(await keys(app)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
	});

	it('rejects unknown projects and targets', async () => {
		const app = await setup();
		await expect(run(app, 'move_project', { project: 'NOPE' })).rejects.toMatchObject({
			status: 404
		});
		await expect(
			run(app, 'move_project', { project: 'AAA', beforeProject: 'NOPE' })
		).rejects.toMatchObject({ status: 404 });
		expect(await keys(app)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
	});

	it('does not log a reorder and keeps order valid after a delete', async () => {
		const app = await setup();
		const totals = () =>
			['AAA', 'BBB', 'CCC', 'DDD'].map(async (key) => (await app.activity.forProject(key)).total);
		const before = totals();
		await run(app, 'move_project', { project: 'DDD', beforeProject: 'AAA' });
		expect(totals()).toEqual(before);
		await run(app, 'delete_project', { project: 'AAA' });
		await run(app, 'move_project', { project: 'CCC', beforeProject: 'DDD' });
		expect(await keys(app)).toEqual(['CCC', 'DDD', 'BBB']);
	});
});

describe('task comments', () => {
	const setup = async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await app.epics.create('SHOP', { title: 'Checkout', tasks: [{ title: 'One' }] }, 'test');
		return app;
	};
	type App = Awaited<ReturnType<typeof setup>>;
	const run = async (app: App, name: string, input: object, actor = 'dashboard') =>
		(await execute(app, operationsByName.get(name)!, input, { actor })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

	it('adds a comment over REST with 201 and shows it in get_task and get_epic', async () => {
		const app = await setup();
		expect(operationsByName.get('add_task_comment')).toMatchObject({
			method: 'POST',
			path: '/tasks/{task}/comments',
			successStatus: 201
		});
		const comment = await run(app, 'add_task_comment', { task: 'SHOP-1', body: 'Looks **good**' });
		expect(comment).toMatchObject({
			author: { name: 'Tester' },
			authorKind: 'human',
			body: 'Looks **good**'
		});

		const task = await run(app, 'get_task', { task: 'SHOP-1' });
		expect(task.comments).toHaveLength(1);
		expect(task.commentCount).toBe(1);
		const [listed] = (await run(app, 'get_epic', { epic: 'SHOP-E1' })).tasks;
		expect(listed.commentCount).toBe(1);
		expect(listed.comments).toBeUndefined();

		await expect(run(app, 'add_task_comment', { task: 'SHOP-1', body: ' ' })).rejects.toThrow();
		await expect(run(app, 'add_task_comment', { task: 'SHOP-9', body: 'x' })).rejects.toMatchObject(
			{ status: 404 }
		);
	});

	it('lets agents change only their own comments and the person only theirs', async () => {
		const app = await setup();
		const comment = await run(
			app,
			'add_task_comment',
			{ task: 'SHOP-1', body: 'a' },
			'repo:claude'
		);
		const stranger = await newTeammate(app, currentViewer(), 'Stranger');
		await expect(
			runAs(stranger, () =>
				run(app, 'update_task_comment', { comment: comment.id, body: 'b' }, 'repo:codex')
			)
		).rejects.toMatchObject({ status: 403 });
		await expect(
			run(app, 'delete_task_comment', { comment: comment.id }, 'dashboard')
		).rejects.toMatchObject({ status: 403 });
		const human = await run(app, 'add_task_comment', { task: 'SHOP-1', body: 'h' });
		await expect(
			run(app, 'delete_task_comment', { comment: human.id }, 'repo:claude')
		).rejects.toMatchObject({ status: 403 });
		const edited = await run(
			app,
			'update_task_comment',
			{ comment: comment.id, body: 'b' },
			'repo:claude'
		);
		expect(edited.body).toBe('b');
		expect(await run(app, 'delete_task_comment', { comment: comment.id }, 'repo:claude')).toEqual({
			deleted: true
		});
		expect(await run(app, 'delete_task_comment', { comment: human.id })).toEqual({ deleted: true });
	});

	it('comments over MCP', async () => {
		const app = await setup();
		const reply = (await handleMcp(
			app,
			{
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: { name: 'add_task_comment', arguments: { task: 'SHOP-1', body: 'Blocked on API' } }
			},
			'claude'
		)) as McpReply;
		expect(reply.result.structuredContent).toMatchObject({
			author: { name: 'Tester' },
			body: 'Blocked on API'
		});
		expect((await app.tasks.detail('SHOP-1')).comments).toHaveLength(1);
		const init = (await handleMcp(
			app,
			{ jsonrpc: '2.0', id: 2, method: 'initialize', params: {} },
			'claude'
		)) as McpReply;
		expect(init.result.instructions).toContain('add_task_comment');
	});
});

describe('epic order', () => {
	const run = async (app: TestApp, name: string, input: object) =>
		(await execute(app, operationsByName.get(name)!, input, { actor: 'dashboard' })) as Promise<
			Record<string, unknown>
		>;
	const keys = async (app: TestApp, project = 'AAA') =>
		(
			(await run(app, 'get_project', { project })) as unknown as { epics: { key: string }[] }
		).epics.map((e) => e.key);
	async function setup() {
		const { app } = await testApp();
		for (const key of ['AAA', 'BBB']) {
			await app.projects.create({ key, name: key }, 'test');
			for (const title of ['One', 'Two', 'Three']) await app.epics.create(key, { title }, 'test');
		}
		return app;
	}

	it('lists epics in creation order and puts new epics last', async () => {
		const app = await setup();
		expect(await keys(app)).toEqual(['AAA-E1', 'AAA-E2', 'AAA-E3']);
		await app.epics.create('AAA', { title: 'Four' }, 'test');
		expect(await keys(app)).toEqual(['AAA-E1', 'AAA-E2', 'AAA-E3', 'AAA-E4']);
	});

	it('moves an epic before another one or last, without touching other projects', async () => {
		const app = await setup();
		await run(app, 'move_epic', { epic: 'AAA-E3', beforeEpic: 'AAA-E1' });
		expect(await keys(app)).toEqual(['AAA-E3', 'AAA-E1', 'AAA-E2']);
		await run(app, 'move_epic', { epic: 'AAA-E3', beforeEpic: null });
		expect(await keys(app)).toEqual(['AAA-E1', 'AAA-E2', 'AAA-E3']);
		await run(app, 'move_epic', { epic: 'aaa-e1' });
		expect(await keys(app)).toEqual(['AAA-E2', 'AAA-E3', 'AAA-E1']);
		expect(await keys(app, 'BBB')).toEqual(['BBB-E1', 'BBB-E2', 'BBB-E3']);
	});

	it('lists the epics ready to work on, in the user order', async () => {
		const app = await setup();
		await app.questions.add('AAA-E1', { questions: [{ question: 'Which?' }] }, 'claude');
		await app.epics.create(
			'AAA',
			{ title: 'Unapproved', specs: [{ title: 'S', content: 'x' }] },
			'test'
		);
		await app.epics.create(
			'AAA',
			{ title: 'Approved', specs: [{ title: 'S', content: 'x' }] },
			'test'
		);
		await app.epics.approveSpecs('AAA-E5', 'test');
		await app.epics.create('AAA', { title: 'Finished', tasks: [{ title: 'T' }] }, 'test');
		for (const stage of ['dev', 'test', 'deploy'])
			await run(app, 'set_task_stage_status', { task: 'AAA-1', stage, status: 'done' });
		const todo = async () =>
			(
				(await run(app, 'get_project', { project: 'AAA', ready: true })) as unknown as {
					epics: { key: string }[];
				}
			).epics.map((e) => e.key);
		// E1 has an open question, E4 an unapproved spec, E6 is done
		expect(await todo()).toEqual(['AAA-E2', 'AAA-E3', 'AAA-E5']);
		await run(app, 'move_epic', { epic: 'AAA-E5', beforeEpic: 'AAA-E2' });
		expect(await todo()).toEqual(['AAA-E5', 'AAA-E2', 'AAA-E3']);
	});

	it('rejects a target from another project and unknown epics', async () => {
		const app = await setup();
		await expect(
			run(app, 'move_epic', { epic: 'AAA-E1', beforeEpic: 'BBB-E1' })
		).rejects.toMatchObject({ status: 400 });
		await expect(run(app, 'move_epic', { epic: 'NOPE-E1' })).rejects.toMatchObject({
			status: 404
		});
		expect(await keys(app)).toEqual(['AAA-E1', 'AAA-E2', 'AAA-E3']);
	});

	it('does not log a reorder', async () => {
		const app = await setup();
		const before = (await app.activity.forProject('AAA')).total;
		await run(app, 'move_epic', { epic: 'AAA-E2', beforeEpic: 'AAA-E1' });
		expect((await app.activity.forProject('AAA')).total).toBe(before);
	});
});

describe('cancelling tasks', () => {
	const setup = async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await app.epics.create(
			'SHOP',
			{ title: 'Checkout', tasks: [{ title: 'One' }, { title: 'Two' }] },
			'test'
		);
		await app.epics.approveSpecs('SHOP-E1', 'dashboard');
		return app;
	};
	type App = Awaited<ReturnType<typeof setup>>;
	const run = async (app: App, name: string, input: object) =>
		(await execute(app, operationsByName.get(name)!, input, { actor: 'claude' })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

	it('leaves a cancelled task out of progress until it is restored', async () => {
		const app = await setup();
		await run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'done' });
		expect((await app.epics.detail('SHOP-E1')).progress.stages.dev.total).toBe(2);

		const cancelled = await run(app, 'update_task', {
			task: 'SHOP-2',
			cancelled: true,
			cancelReason: 'Out of scope'
		});
		expect(cancelled.cancelledAt).not.toBeNull();
		const epic = await app.epics.detail('SHOP-E1');
		expect(epic.tasks).toHaveLength(2);
		expect(epic.progress.stages.dev).toMatchObject({ total: 1, done: 1, percent: 100 });
		expect((await app.projects.list())[0].progress.stages.dev.total).toBe(1);
		expect((await app.activity.forProject('SHOP')).items[0].message).toBe(
			'Cancelled task SHOP-2 — Out of scope'
		);

		const restored = await run(app, 'update_task', { task: 'SHOP-2', cancelled: false });
		expect(restored.cancelledAt).toBeNull();
		expect((await app.epics.detail('SHOP-E1')).progress.stages.dev.total).toBe(2);
	});

	it('refuses stage changes on a cancelled task', async () => {
		const app = await setup();
		await run(app, 'update_task', { task: 'SHOP-1', cancelled: true });
		await expect(
			run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'done' })
		).rejects.toThrow('Task SHOP-1 is cancelled; restore it first');
		await expect(
			run(app, 'update_task', { task: 'SHOP-1', stages: { dev: 'done' } })
		).rejects.toThrow('cancelled');
		await expect(
			run(app, 'move_task', { task: 'SHOP-1', stage: 'dev', status: 'done' })
		).rejects.toThrow('cancelled');
		await expect(
			run(app, 'move_task', { task: 'SHOP-1', beforeTask: 'SHOP-2' })
		).resolves.toBeTruthy();
	});

	it('is idempotent and logs once', async () => {
		const app = await setup();
		const first = await run(app, 'update_task', { task: 'SHOP-1', cancelled: true });
		const again = await run(app, 'update_task', {
			task: 'SHOP-1',
			cancelled: true,
			cancelReason: 'later'
		});
		expect(again.cancelledAt).toBe(first.cancelledAt);
		await run(app, 'update_task', { task: 'SHOP-1', cancelled: false });
		await run(app, 'update_task', { task: 'SHOP-1', cancelled: false });
		const types = (await app.activity.forProject('SHOP')).items
			.map((item) => item.action)
			.filter((action) => action === 'task.cancelled' || action === 'task.restored');
		expect(types.sort()).toEqual(['task.cancelled', 'task.restored']);
	});

	it('restores and changes a stage in one call, and refuses cancelling with a stage change', async () => {
		const app = await setup();
		await run(app, 'update_task', { task: 'SHOP-1', cancelled: true });
		const task = await run(app, 'update_task', {
			task: 'SHOP-1',
			cancelled: false,
			stages: { dev: 'done' }
		});
		expect(task).toMatchObject({ cancelledAt: null, stages: { dev: 'done' } });
		await expect(
			run(app, 'update_task', { task: 'SHOP-1', cancelled: true, stages: { test: 'done' } })
		).rejects.toThrow('Task SHOP-1 is cancelled; restore it first');
		expect((await app.tasks.get('SHOP-1')).cancelledAt).toBeNull();
	});

	it('refuses cancelReason without cancelled: true', async () => {
		const app = await setup();
		await expect(run(app, 'update_task', { task: 'SHOP-1', cancelReason: 'x' })).rejects.toThrow(
			'cancelReason'
		);
		await expect(
			run(app, 'update_task', { task: 'SHOP-1', cancelled: false, cancelReason: 'x' })
		).rejects.toThrow('cancelReason');
	});
});

describe('merged operations', () => {
	const setup = async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await app.projects.create({ key: 'other', name: 'Other' }, 'test');
		await app.epics.create('SHOP', { title: 'E', tasks: [{ title: 'T' }] }, 'test');
		await app.epics.create('OTHER', { title: 'F' }, 'test');
		return app;
	};
	const run = async (app: Awaited<ReturnType<typeof setup>>, name: string, input: object) =>
		(await execute(app, operationsByName.get(name)!, input, { actor: 'claude' })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

	it('add_spec works for each owner and get_project, get_epic and get_task list them', async () => {
		const app = await setup();
		const p = await run(app, 'add_spec', { project: 'SHOP', title: 'P' });
		const e = await run(app, 'add_spec', { epic: 'SHOP-E1', title: 'E' });
		const t = await run(app, 'add_spec', { task: 'SHOP-1', title: 'T' });
		expect([p, e, t].map((x) => [x.epicId === null, x.taskId === null])).toEqual([
			[true, true],
			[false, true],
			[false, false]
		]);
		const ids = (specs: { id: string }[]) => specs.map((x) => x.id);
		expect(ids((await run(app, 'get_project', { project: 'SHOP' })).specs)).toEqual([p.id]);
		expect(ids((await run(app, 'get_epic', { epic: 'SHOP-E1' })).specs)).toContain(e.id);
		expect(ids((await run(app, 'get_task', { task: 'SHOP-1' })).specs)).toContain(t.id);
	});

	it('rejects zero or several spec owners', async () => {
		const app = await setup();
		const message = 'Send exactly one of project, epic or task';
		await expect(run(app, 'add_spec', { title: 'x' })).rejects.toThrow(message);
		await expect(
			run(app, 'add_spec', { project: 'SHOP', epic: 'SHOP-E1', title: 'x' })
		).rejects.toThrow(message);
	});

	it('update_question answers, ignores and reopens through status', async () => {
		const app = await setup();
		const [q] = await app.questions.add(
			'SHOP-E1',
			{ questions: [{ question: 'Which?' }] },
			'claude'
		);
		await expect(
			run(app, 'update_question', { question: q.id, status: 'answered' })
		).rejects.toThrow('answer');
		const answered = await run(app, 'update_question', {
			question: q.id,
			status: 'answered',
			answer: 'A'
		});
		expect(answered).toMatchObject({
			status: 'answered',
			answer: 'A',
			answeredBy: { user: { name: 'Tester' }, agent: null, source: null }
		});
		const ignored = await run(app, 'update_question', { question: q.id, status: 'ignored' });
		expect(ignored).toMatchObject({ status: 'ignored', answer: null });
		const reopened = await run(app, 'update_question', { question: q.id, status: 'open' });
		expect(reopened).toMatchObject({ status: 'open', answeredBy: null });
		const both = await run(app, 'update_question', {
			question: q.id,
			context: 'Why',
			answer: 'B'
		});
		expect(both).toMatchObject({ context: 'Why', status: 'answered', answer: 'B' });
	});

	it('no longer knows the removed operations', async () => {
		const app = await setup();
		for (const name of [
			'add_project_spec',
			'add_epic_spec',
			'add_task_spec',
			'list_project_specs',
			'list_epic_specs',
			'list_task_specs',
			'answer_question',
			'ignore_question',
			'reopen_question',
			'get_project_activity',
			'get_epic_activity',
			'cancel_task',
			'restore_task'
		]) {
			expect(operationsByName.has(name)).toBe(false);
			const reply = (await handleMcp(
				app,
				{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name } },
				'x'
			)) as McpReply;
			expect(reply.error.code).toBe(-32602);
		}
	});
});

describe('blocking tasks', () => {
	const setup = async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
		await app.epics.create(
			'SHOP',
			{ title: 'Checkout', tasks: [{ title: 'One' }, { title: 'Two' }] },
			'test'
		);
		await app.epics.approveSpecs('SHOP-E1', 'dashboard');
		return app;
	};
	type App = Awaited<ReturnType<typeof setup>>;
	const run = async (app: App, name: string, input: object, actor = 'claude') =>
		(await execute(app, operationsByName.get(name)!, input, { actor })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

	it('blocks as an agent, unblocks as a person, and logs both', async () => {
		const app = await setup();
		const blocked = await run(app, 'update_task', {
			task: 'SHOP-1',
			blocked: true,
			blockReason: 'Waiting on API keys'
		});
		expect(blocked).toMatchObject({
			blockedBy: { user: { name: 'Tester' }, agent: null, source: null },
			blockReason: 'Waiting on API keys'
		});
		expect(blocked.blockedAt).not.toBeNull();
		expect((await app.activity.forProject('SHOP')).items[0].message).toBe(
			'Blocked task SHOP-1: Waiting on API keys'
		);

		const unblocked = await run(
			app,
			'update_task',
			{ task: 'SHOP-1', blocked: false },
			'dashboard'
		);
		expect(unblocked).toMatchObject({ blockedAt: null, blockedBy: null, blockReason: null });
		expect((await app.activity.forProject('SHOP')).items[0].message).toBe('Unblocked task SHOP-1');
	});

	it('refuses every stage change with 409 task_blocked while blocked', async () => {
		const app = await setup();
		await run(app, 'update_task', { task: 'SHOP-1', blocked: true, blockReason: 'No keys' });
		const refused = expect.objectContaining({
			status: 409,
			body: { error: expect.objectContaining({ code: 'task_blocked' }) }
		});
		const message = expect.stringContaining('No keys');
		for (const attempt of [
			() => run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'done' }),
			() => run(app, 'update_task', { task: 'SHOP-1', stages: { dev: 'done' } }),
			() => run(app, 'move_task', { task: 'SHOP-1', stage: 'dev', status: 'done' }, 'dashboard')
		]) {
			await expect(attempt()).rejects.toEqual(refused);
			await expect(attempt()).rejects.toHaveProperty('message', message);
		}
		await expect(
			run(app, 'move_task', { task: 'SHOP-1', beforeTask: 'SHOP-2' })
		).resolves.toBeTruthy();
		await run(app, 'update_task', { task: 'SHOP-1', blocked: false }, 'dashboard');
		await expect(
			run(app, 'set_task_stage_status', { task: 'SHOP-1', stage: 'dev', status: 'done' })
		).resolves.toBeTruthy();
	});

	it('refuses an agent unblocking, with 403', async () => {
		const app = await setup();
		await run(app, 'update_task', { task: 'SHOP-1', blocked: true });
		for (const actor of ['repo:claude', 'mcp', 'api'])
			await expect(
				run(app, 'update_task', { task: 'SHOP-1', blocked: false }, actor)
			).rejects.toMatchObject({
				status: 403,
				message: 'Only a person can unblock a task, from the Briefline UI'
			});
		expect((await app.tasks.get('SHOP-1')).blockedAt).not.toBeNull();
	});

	it('refuses blocking a cancelled task with 409', async () => {
		const app = await setup();
		await run(app, 'update_task', { task: 'SHOP-1', cancelled: true });
		await expect(run(app, 'update_task', { task: 'SHOP-1', blocked: true })).rejects.toMatchObject({
			status: 409,
			body: { error: { message: 'Task SHOP-1 is cancelled; restore it first' } }
		});
		expect((await app.tasks.get('SHOP-1')).blockedAt).toBeNull();
	});

	it('is idempotent, and rejects blockReason without blocked: true', async () => {
		const app = await setup();
		const first = await run(app, 'update_task', { task: 'SHOP-1', blocked: true });
		const again = await run(app, 'update_task', {
			task: 'SHOP-1',
			blocked: true,
			blockReason: 'x'
		});
		expect(again.blockedAt).toBe(first.blockedAt);
		const logged = (await app.activity.forProject('SHOP')).items.filter(
			(i) => i.action === 'task.blocked'
		);
		expect(logged).toHaveLength(1);
		await expect(run(app, 'update_task', { task: 'SHOP-1', blockReason: 'x' })).rejects.toThrow(
			'blockReason'
		);
	});

	it('leaves an epic with only blocked unfinished tasks out of the ready list', async () => {
		const app = await setup();
		expect((await app.epics.workToDo('SHOP')).map((e) => e.key)).toEqual(['SHOP-E1']);
		await run(app, 'update_task', { task: 'SHOP-1', blocked: true });
		expect(await app.epics.workToDo('SHOP')).toHaveLength(1);
		await run(app, 'update_task', { task: 'SHOP-2', blocked: true });
		expect(await app.epics.workToDo('SHOP')).toHaveLength(0);
	});
});
