import { describe, expect, it } from 'vitest';
import { createContainer } from '../../container.ts';
import { openDatabase, run } from '../../db/connection.ts';
import { testConfig } from '../../testing/app.ts';
import { briefSchema } from '#lib/shared/domain/schemas.ts';

const legacy = {
	summary: 'Checkout gets faster.',
	whyItMatters: 'Fewer abandoned carts.',
	whatChanges: [],
	acceptance: [],
	risks: [],
	openQuestions: ['Keep guest checkout?'],
	glossary: [],
	effort: 'M',
	readingMinutes: 1,
	source: 'agent:claude',
	generatedAt: '2026-01-01T00:00:00.000Z'
};

describe('briefs stored with the removed openQuestions field', () => {
	it('still read back', () => {
		const db = openDatabase(':memory:');
		const app = createContainer(db, { config: testConfig(), env: {}, fetch });
		app.projects.create({ key: 'BR', name: 'Briefs' }, 'test');
		const epic = app.epics.create('BR', { title: 'E' }, 'test');
		const spec = app.specs.insert(epic.id, null, { title: 'Plan', content: '# Plan' });
		run(db, 'UPDATE specs SET brief = :brief WHERE id = :id', {
			brief: JSON.stringify(legacy),
			id: spec.id
		});
		expect(app.specs.get(spec.id).brief).toMatchObject({ summary: legacy.summary, effort: 'M' });
	});

	it('are stripped from agent input instead of rejected', () => {
		const { source: _s, generatedAt: _g, ...input } = legacy;
		const parsed = briefSchema.parse(input);
		expect(parsed).not.toHaveProperty('openQuestions');
	});
});
