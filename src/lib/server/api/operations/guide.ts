import { z } from 'zod';
import { HOW_TO_TOPICS, howTo } from '../../modules/guide/how-to.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const guideOperations: Operation[] = [
	defineOperation({
		name: 'how_to',
		method: 'GET',
		path: '/how-to',
		tag: 'Guide',
		summary: 'Explains Briefline concepts; start here',
		input: z.object({ topic: z.enum(HOW_TO_TOPICS).optional() }),
		run: (_app, { topic }) => howTo(topic)
	})
];
