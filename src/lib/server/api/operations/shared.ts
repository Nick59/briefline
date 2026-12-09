import { z } from 'zod';
import { InvalidInputError } from '../../core/errors.ts';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../modules/activity/constants.ts';
import type { Page } from '#lib/shared/domain/types.ts';

export const ref = (what: string) => z.string().min(1).describe(`${what} id or key`);
export const project = ref('Project (e.g. PMA)');
export const team = ref('Team');
export const epic = ref('Epic (e.g. PMA-E1)');
export const task = ref('Task (e.g. PMA-12)');
export const question = z.string().min(1).describe('Question id');
export const comment = z.string().min(1).describe('Comment id');
export const spec = z.string().min(1).describe('Spec id');
export const limit = z.coerce.number().int().min(1).max(500).optional();
export const pagedResult = <T>(page: Page<T>, paging: { limit?: number; offset?: number }) =>
	listedPage(page, {
		...paging,
		limit: Math.min(paging.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE)
	});

export const listedPage = <T>(page: Page<T>, paging: { limit: number; offset?: number }) => {
	const limit = paging.limit;
	const offset = paging.offset ?? 0;
	const end = offset + page.items.length;
	const hasMore = end < page.total;
	return { ...page, limit, offset, hasMore, nextOffset: hasMore ? end : null };
};

export const decodeBase64 = (data: string) => {
	// Padding-free input is accepted; anything else outside the alphabet is not an image anyway.
	if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(data)) throw new InvalidInputError('data is not base64');
	return Buffer.from(data, 'base64');
};

export const BRIEF_GUIDANCE = `The brief is for humans who are not engineers (product managers, designers, stakeholders): describe outcomes and impact, not code. Keep each list item to one plain sentence. Never invent requirements the spec does not state; leave a list empty when the spec is silent. effort is a T-shirt size (S, M, L or XL); readingMinutes is about the spec's word count divided by 200.`;
export const BRIEF_REQUIRED = `brief is required when an agent creates or changes a spec's content over MCP. Write it for non-engineers: summary, whyItMatters, whatChanges, acceptance, risks, openQuestions, glossary, effort (S, M, L, XL) and readingMinutes. Describe outcomes, not code; one plain sentence per item; never invent requirements; leave a list empty when the spec is silent.`;
export const briefCheck = (input: { brief?: unknown }) => (input.brief ? null : BRIEF_REQUIRED);

export const connection = z.string().min(1).describe('Ticketing connection id');
export const pick = <T extends Record<string, unknown>, K extends keyof T>(
	input: T,
	...keys: K[]
) =>
	Object.fromEntries(Object.entries(input).filter(([k]) => !keys.includes(k as K))) as Omit<T, K>;

export const specOwner = (input: { project?: string; epic?: string; task?: string }) => {
	const owners = (['project', 'epic', 'task'] as const).filter((type) => input[type]);
	if (owners.length !== 1) throw new InvalidInputError('Send exactly one of project, epic or task');
	return { type: owners[0], id: input[owners[0]]! };
};
