import { z } from 'zod';
import {
	addEpicQuestionsSchema,
	questionStatusSchema,
	replyToQuestionSchema,
	updateQuestionSchema
} from '#lib/shared/domain/schemas.ts';
import { InvalidInputError } from '../../core/errors.ts';
import { epic, question, pick } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const questionsOperations: Operation[] = [
	defineOperation({
		name: 'add_epic_questions',
		method: 'POST',
		path: '/epics/{epic}/questions',
		tag: 'Questions',
		summary: 'Ask one or more questions on an epic',
		description:
			'Opens question threads. Ask anything unclear before starting the epic; people open threads here too. While a question is open, no task of the epic can be started (409 open_questions). A person answers or ignores them in the dashboard; add details later with reply_to_question.',
		input: addEpicQuestionsSchema.extend({ epic }),
		successStatus: 201,
		run: (app, input, { actor }) => app.questions.add(input.epic, pick(input, 'epic'), actor)
	}),
	defineOperation({
		name: 'reply_to_question',
		method: 'POST',
		path: '/questions/{question}/replies',
		tag: 'Questions',
		summary: 'Reply in a question thread',
		description:
			'Adds a markdown message to the thread. Agents use it to add details or findings; it does not answer, ignore or reopen the question. Allowed in any status.',
		input: replyToQuestionSchema.extend({ question }),
		successStatus: 201,
		run: (app, input, { actor }) =>
			app.questions.reply(input.question, pick(input, 'question'), actor)
	}),
	defineOperation({
		name: 'update_question',
		method: 'PATCH',
		path: '/questions/{question}',
		tag: 'Questions',
		summary: 'Edit a question, and answer, ignore or reopen it',
		description:
			'status answered resolves the thread with a final answer (send answer; answer alone implies answered), ignored means the agent uses its own judgement, open reopens it and clears the answer. Edits to the text, context or options and a status change can be sent together. Use reply_to_question to add details without resolving the thread.',
		input: updateQuestionSchema.extend({
			question,
			status: questionStatusSchema.optional(),
			answer: z.string().optional().describe('Final answer, with status answered')
		}),
		run: async (app, { question, status, answer, ...fields }, { actor }) => {
			const target = status ?? (answer === undefined ? undefined : 'answered');
			if (target === 'answered' && answer === undefined)
				throw new InvalidInputError('Send answer with status answered');
			if (target !== undefined && target !== 'answered' && answer !== undefined)
				throw new InvalidInputError('answer only goes with status answered');
			let result =
				target === undefined || Object.keys(fields).length
					? await app.questions.update(question, fields, actor)
					: undefined;
			if (target === 'answered')
				result = await app.questions.answer(question, { answer: answer! }, actor);
			else if (target === 'ignored') result = await app.questions.ignore(question, actor);
			else if (target === 'open') result = await app.questions.reopen(question, actor);
			return result;
		}
	}),
	defineOperation({
		name: 'delete_question',
		method: 'DELETE',
		path: '/questions/{question}',
		tag: 'Questions',
		summary: 'Delete a question',
		input: z.object({ question }),
		run: async (app, { question }, { actor }) => {
			await app.questions.delete(question, actor);
			return { deleted: true };
		}
	})
];
