import type { CodingLevel, ProfileRole } from '../constants.ts';
import type { ISODate } from './common.ts';

export interface UserProfile {
	name: string;
	role: ProfileRole;
	roleOther: string | null;
	codingLevel: CodingLevel;
	language: string | null;
	updatedAt: ISODate;
}

export interface UserProfileView {
	profile: UserProfile | null;
	/** How agents should write for this user; null until a profile is set. */
	guidance: string | null;
}
