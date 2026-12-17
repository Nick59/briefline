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
			'Opens question threads; ask before starting the epic. While one is open no task can start (409 open_questions). Add details later with reply_to_question.',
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
			'Adds a markdown message in any status; it does not answer, ignore or reopen the thread.',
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
			'`status` answered (send `answer`; an answer alone implies answered), ignored or open (clears the answer). Text, context and options can change in the same call.',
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
