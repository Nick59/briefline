import type { Spec, SpecSummary } from '#lib/shared/domain/types.ts';

export const toSpecSummary = ({ content: _content, brief, ...rest }: Spec): SpecSummary => ({
	...rest,
	hasBrief: brief !== null
});
