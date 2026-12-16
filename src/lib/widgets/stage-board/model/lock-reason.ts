import type { EpicDetail } from '#lib/shared/domain/types.ts';

type LockInputs = Pick<EpicDetail, 'specsRequired' | 'specsApprovedAt' | 'openQuestions'>;

export function lockReason(epic: LockInputs): string | null {
	if (epic.specsRequired && !epic.specsApprovedAt) return 'Specs not approved';
	if (epic.openQuestions > 0) return 'Open threads to resolve';
	return null;
}
