import { describe, expect, it } from 'vitest';
import { run } from '../../db/connection.ts';
import { insertTeam, testDb } from '../../testing/pglite.ts';
import { QuestionRepository } from './repository.ts';
import type { EpicQuestion, QuestionMessage } from '#lib/shared/domain/types.ts';

const question = (id: string, position: number): EpicQuestion => ({
	id,
	epicId: 'e1',
	position,
	question: id,
	context: null,
	options: [],
	status: 'open',
	answer: null,
	askedBy: { user: null, agent: 'repo:claude', source: null },
	answeredBy: null,
	createdAt: 't',
	answeredAt: null,
	messages: []
});

const message = (id: string, questionId: string, createdAt: string): QuestionMessage => ({
	id,
	questionId,
	author: { user: null, agent: 'repo:nick', source: null },
	body: id,
	createdAt
});

describe('QuestionRepository messages', () => {
	const setup = async () => {
		const db = await testDb();
		await run(
			db,
			`INSERT INTO projects (id, team_id, key, name, created_at, updated_at) VALUES ('p1', '${await insertTeam(db)}', 'PMA', 'PM', 't', 't')`
		);
		await run(
			db,
			`INSERT INTO epics (id, project_id, key, title, created_at, updated_at)
			 VALUES ('e1', 'p1', 'PMA-E1', 'Epic', 't', 't')`
		);
		const repo = new QuestionRepository(db);
		await repo.insert(question('q1', 0));
		await repo.insert(question('q2', 1));
		return repo;
	};

	it('returns messages oldest first with each question, in list and find', async () => {
		const repo = await setup();
		await repo.insertMessage(message('m2', 'q1', '2'));
		await repo.insertMessage(message('m1', 'q1', '1'));
		await repo.insertMessage(message('m3', 'q2', '3'));
		const [first, second] = await repo.listByEpic('e1');
		expect(first.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
		expect(second.messages.map((m) => m.id)).toEqual(['m3']);
		expect((await repo.find('q1'))?.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
	});

	it('deletes messages with their question', async () => {
		const repo = await setup();
		await repo.insertMessage(message('m1', 'q1', '1'));
		await repo.delete('q1');
		expect(await repo.find('q1')).toBeUndefined();
		expect((await repo.listByEpic('e1')).map((q) => q.id)).toEqual(['q2']);
		await repo.insertMessage(message('m2', 'q2', '2'));
		expect((await repo.find('q2'))?.messages).toHaveLength(1);
	});
});
