import { describe, expect, it } from 'vitest';
import type { WorkStatus } from '#lib/shared/domain/constants.ts';
import { reachedStage } from './reached-stage.ts';

const task = (dev: WorkStatus, test: WorkStatus, deploy: WorkStatus = 'todo') => ({
	stages: { dev, test, deploy }
});

describe('reachedStage', () => {
	it('puts every task in dev', () => {
		expect(reachedStage(task('todo', 'todo'), 'dev')).toBe(true);
	});
	it('keeps a task out of test until dev is done', () => {
		expect(reachedStage(task('in_progress', 'todo'), 'test')).toBe(false);
		expect(reachedStage(task('done', 'todo'), 'test')).toBe(true);
	});
	it('keeps a task out of deploy until dev and test are done', () => {
		expect(reachedStage(task('done', 'in_progress'), 'deploy')).toBe(false);
		expect(reachedStage(task('done', 'done'), 'deploy')).toBe(true);
	});
});
