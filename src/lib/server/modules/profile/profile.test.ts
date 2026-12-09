import { describe, expect, it } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations/index.ts';
import { handleMcp } from '../../mcp/handler.ts';
import { profileGuidance } from '#lib/shared/domain/profile-guidance.ts';
import { systemPrompt, userPrompt } from '../briefs/claude-translator.ts';
import { BriefService } from '../briefs/service.ts';
import type { BriefInput, BriefTranslator } from '../briefs/translator.ts';
import { newUser, testApp, type TestApp } from '../../testing/app.ts';
import type { UserProfile } from '#lib/shared/domain/types.ts';
import { one } from '../../db/connection.ts';

const run = async (app: TestApp, name: string, input: object = {}) =>
	(await execute(app, operationsByName.get(name)!, input, { actor: 'claude' })) as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const base = { role: 'developer', codingLevel: 'expert' } as const;

const initialize = async (app: TestApp) =>
	(
		(await handleMcp(
			app,
			{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
			'claude'
		)) as {
			result: { instructions: string };
		}
	).result.instructions;

describe('user profile', () => {
	it('is null before it is set, then stored and returned with guidance', async () => {
		const { app } = await testApp();
		expect(await run(app, 'get_user_profile')).toEqual({ profile: null, guidance: null });
		const saved = await run(app, 'update_user_profile', {
			...base,
			language: ' French ',
			roleOther: 'ignored'
		});
		expect(saved.profile).toMatchObject({
			name: 'Tester',
			role: 'developer',
			roleOther: null,
			codingLevel: 'expert',
			language: 'French'
		});
		expect(saved.guidance).toContain('Be concise and technical');
		expect(saved.guidance).toContain('French');
		expect(await run(app, 'get_user_profile')).toEqual(saved);

		const other = await run(app, 'update_user_profile', {
			role: 'other',
			roleOther: 'data analyst',
			codingLevel: 'none'
		});
		expect(other.profile).toMatchObject({ roleOther: 'data analyst', language: null });
		expect(await one(app.db, 'SELECT COUNT(*) AS n FROM user_profile')).toEqual({ n: 1 });
	});

	it('rejects invalid input', async () => {
		const { app } = await testApp();
		for (const bad of [
			{ ...base, role: 'wizard' },
			{ ...base, codingLevel: 'god' },
			{ codingLevel: 'none' }
		]) {
			await expect(run(app, 'update_user_profile', bad)).rejects.toMatchObject({
				status: 400
			});
		}
		expect(await run(app, 'get_user_profile')).toEqual({ profile: null, guidance: null });
	});

	it('derives guidance from the coding level, role and language', () => {
		const profile = (codingLevel: UserProfile['codingLevel'], rest: Partial<UserProfile> = {}) =>
			profileGuidance({
				name: 'Ann',
				role: 'product_owner',
				roleOther: null,
				codingLevel,
				language: null,
				updatedAt: 't',
				...rest
			});
		expect(profile('none')).toContain('avoid jargon, explain technical terms');
		expect(profile('beginner')).toContain('avoid jargon, explain technical terms');
		expect(profile('intermediate')).toContain('normal technical vocabulary');
		expect(profile('expert')).toContain('Be concise and technical; code-level detail is welcome');
		expect(profile('none')).toContain('product owner');
		expect(profile('none', { role: 'other', roleOther: 'analyst', language: 'English' })).toMatch(
			/analyst.*Write briefs in English/
		);
	});

	it('is added to the MCP initialize instructions only when set', async () => {
		const { app } = await testApp();
		const before = await initialize(app);
		expect(before).toContain('get_last_session');
		expect(before).toContain('register_agent');
		expect(before).toContain('get_inbox');
		expect(before).toContain('ack_inbox it with the seq you received');
		expect(before).toContain('`meanwhile` block');
		expect(before).toContain("The user's profile is at the end of these instructions");
		expect(before).toContain('Call how_to for the concepts');
		expect(before).not.toContain('Guidance:');
		await run(app, 'update_user_profile', { ...base, language: 'French' });
		const after = await initialize(app);
		expect(after).toContain('User: Tester, developer, expert coder, prefers French. Guidance:');
		expect(after).toContain('Be concise and technical');
	});

	it('reaches the translate prompt but not the offline translator', () => {
		const audience = profileGuidance({
			name: 'Ann',
			role: 'designer',
			roleOther: null,
			codingLevel: 'none',
			language: 'French',
			updatedAt: 't'
		});
		expect(systemPrompt(audience)).toContain(audience);
		expect(systemPrompt()).not.toContain('About the reader');
		expect(userPrompt({ title: 'T', content: 'C', audience })).not.toContain('French');
	});

	it('passes the guidance to the translator when a spec is translated', async () => {
		const { app } = await testApp();
		await app.projects.create({ key: 'PR', name: 'Profile' }, 'test');
		const spec = await app.specs.createForProject('PR', { title: 'S', content: 'Body' }, 'test');
		const seen: BriefInput[] = [];
		const translator: BriefTranslator = {
			id: 'fake',
			translate: async (input) => {
				seen.push(input);
				return (await new BriefService(null).translate(input, 'heuristic')) as never;
			}
		};
		const { deps, repos, profile } = app.specs as unknown as Record<string, unknown>;
		const specs = new (app.specs.constructor as new (...args: unknown[]) => typeof app.specs)(
			deps,
			repos,
			profile,
			new BriefService(translator)
		);
		await specs.translate(spec.id, 'test');
		expect(seen[0].audience).toBeUndefined();
		await run(app, 'update_user_profile', { ...base, codingLevel: 'none' });
		await specs.translate(spec.id, 'test');
		expect(seen[1].audience).toContain('plain language');
	});

	it('is kept per user, and each user is greeted by their account name', async () => {
		const { app, as } = await testApp();
		const ada = await newUser(app, 'Ada');
		await run(app, 'update_user_profile', { ...base, language: 'French' });
		expect(await as(ada, () => run(app, 'get_user_profile'))).toEqual({
			profile: null,
			guidance: null
		});
		await as(ada, () => run(app, 'update_user_profile', { role: 'designer', codingLevel: 'none' }));
		expect(await as(ada, () => initialize(app))).toContain('User: Ada, designer');
		expect(await initialize(app)).toContain('User: Tester, developer');
		expect(await one(app.db, 'SELECT COUNT(*) AS n FROM user_profile')).toEqual({ n: 2 });
	});

	it('renames the user with the profile and rejects reserved names without saving anything', async () => {
		const { app } = await testApp();
		await expect(run(app, 'update_user_profile', { ...base, name: 'Seed' })).rejects.toThrow();
		await expect(run(app, 'update_user_profile', { ...base, name: 'a:b' })).rejects.toThrow();
		expect(await run(app, 'get_user_profile')).toEqual({ profile: null, guidance: null });
		const saved = await run(app, 'update_user_profile', { ...base, name: ' Grace ' });
		expect(saved.profile.name).toBe('Grace');
		expect(await one(app.db, 'SELECT name FROM users WHERE name = :n', { n: 'Grace' })).toEqual({
			name: 'Grace'
		});
	});
});
