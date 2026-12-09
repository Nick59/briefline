import { currentAuthor } from '../../core/author.ts';
import {
	addEpicQuestionsSchema,
	answerQuestionSchema,
	replyToQuestionSchema,
	updateQuestionSchema,
	type AddEpicQuestionsInput,
	type UpdateQuestionInput
} from '#lib/shared/domain/schemas.ts';
import type { Epic, EpicQuestion, QuestionMessage } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import type { PlanningRepositories } from '../planning/repositories.ts';
import { NotFoundError } from '../../core/errors.ts';
import type { DomainEvent } from '../../core/events.ts';
import { newId, now } from '../../core/ids.ts';
import { requireEpic, planningLookup, type PlanningLookup } from '../planning/lookup.ts';
import { transaction } from '../../db/connection.ts';

type QuestionEvent = Extract<DomainEvent, { type: `question.${string}` }>['type'];

const MAX_STORED = 500;

const summarize = (markdown: string) => {
	const line = markdown.trim().split('\n')[0];
	return line.length > 120 ? `${line.slice(0, 117)}...` : line;
};

export class QuestionService {
	readonly #lookup: PlanningLookup;

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: PlanningRepositories
	) {
		this.#lookup = planningLookup(repos);
	}

	async get(id: string, lock = false): Promise<EpicQuestion> {
		const question = await this.repos.questions.find(id, lock);
		if (!question) throw new NotFoundError('Question', id);
		return question;
	}

	async add(
		epicIdOrKey: string,
		input: AddEpicQuestionsInput,
		actor: string
	): Promise<EpicQuestion[]> {
		const data = addEpicQuestionsSchema.parse(input);
		const { db } = this.deps;
		const { repos } = this;
		return await transaction(db, async () => {
			const epic = await requireEpic(this.#lookup, epicIdOrKey, true);
			let position = await repos.questions.nextPosition(epic.id);
			const created: EpicQuestion[] = [];
			for (const item of data.questions) {
				const question: EpicQuestion = {
					id: newId(),
					epicId: epic.id,
					position: position++,
					question: item.question,
					context: item.context || null,
					options: item.options ?? [],
					status: 'open',
					answer: null,
					askedBy: currentAuthor(actor),
					answeredBy: null,
					createdAt: now(),
					answeredAt: null,
					messages: []
				};
				await repos.questions.insert(question);
				created.push(question);
			}
			await this.#emit('question.added', epic, created[0], actor, created);
			return created;
		});
	}

	async update(id: string, input: UpdateQuestionInput, actor: string): Promise<EpicQuestion> {
		const data = updateQuestionSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const current = await this.get(id, true);
			const question: EpicQuestion = {
				...current,
				question: data.question ?? current.question,
				context: data.context === undefined ? current.context : data.context || null,
				options: data.options ?? current.options
			};
			await this.repos.questions.update(question);
			await this.#emit('question.updated', await this.#epic(question), question, actor);
			return question;
		});
	}

	/** Adds to the thread without touching its status, so a resolved thread can still gain knowledge. */
	async reply(id: string, input: { body: string }, actor: string): Promise<QuestionMessage> {
		const { body } = replyToQuestionSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			const question = await this.get(id, true);
			const message: QuestionMessage = {
				id: newId(),
				questionId: question.id,
				author: currentAuthor(actor),
				body,
				createdAt: now()
			};
			await this.repos.questions.insertMessage(message);
			await this.#emit(
				'question.replied',
				await this.#epic(question),
				question,
				actor,
				undefined,
				body
			);
			return message;
		});
	}

	async answer(id: string, input: { answer: string }, actor: string): Promise<EpicQuestion> {
		const { answer } = answerQuestionSchema.parse(input);
		return await this.#resolve(id, 'answered', answer, 'question.answered', actor);
	}

	async ignore(id: string, actor: string): Promise<EpicQuestion> {
		return await this.#resolve(id, 'ignored', null, 'question.ignored', actor);
	}

	async reopen(id: string, actor: string): Promise<EpicQuestion> {
		return await transaction(this.deps.db, async () => {
			const current = await this.get(id, true);
			const question: EpicQuestion = {
				...current,
				status: 'open',
				answer: null,
				answeredBy: null,
				answeredAt: null
			};
			await this.repos.questions.update(question);
			await this.#emit('question.reopened', await this.#epic(question), question, actor);
			return question;
		});
	}

	async delete(id: string, actor: string) {
		return await transaction(this.deps.db, async () => {
			const question = await this.get(id, true);
			await this.repos.questions.delete(id);
			await this.#emit('question.deleted', await this.#epic(question), question, actor);
		});
	}

	async #resolve(
		id: string,
		status: 'answered' | 'ignored',
		answer: string | null,
		event: QuestionEvent,
		actor: string
	): Promise<EpicQuestion> {
		return await transaction(this.deps.db, async () => {
			const question: EpicQuestion = {
				...(await this.get(id, true)),
				status,
				answer,
				answeredBy: currentAuthor(actor),
				answeredAt: now()
			};
			await this.repos.questions.update(question);
			await this.#emit(event, await this.#epic(question), question, actor);
			return question;
		});
	}

	async #epic(question: EpicQuestion): Promise<Epic> {
		return await requireEpic(this.#lookup, question.epicId);
	}

	async #emit(
		type: QuestionEvent,
		epic: Epic,
		question: EpicQuestion,
		actor: string,
		added?: EpicQuestion[],
		body?: string
	) {
		await this.deps.events.emit({
			type,
			projectId: epic.projectId,
			epicId: epic.id,
			taskId: null,
			actor,
			data: {
				key: epic.key,
				title: summarize(question.question),
				count: added?.length,
				questionId: question.id,
				questionIds: added?.map((q) => q.id),
				question: question.question.slice(0, MAX_STORED),
				answer: type === 'question.answered' ? question.answer?.slice(0, MAX_STORED) : undefined,
				body: body?.slice(0, MAX_STORED)
			}
		});
	}
}
