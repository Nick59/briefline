import type { CodingLevel, ProfileRole } from '#lib/shared/domain/constants.ts';
import type { UserProfile } from '#lib/shared/domain/types.ts';
import { one, run, type Db } from '../../db/connection.ts';
import { isSystem } from '../../core/viewer.ts';

interface ProfileRow {
	name: string;
	role: string;
	role_other: string | null;
	coding_level: string;
	language: string | null;
	updated_at: string;
}

export class ProfileRepository {
	constructor(private readonly db: Db) {}

	async get(): Promise<UserProfile | null> {
		// System work, such as seeding the demo, acts for nobody and so has no profile.
		if (isSystem()) return null;
		const row = await one<ProfileRow>(
			this.db,
			'SELECT p.*, u.name FROM user_profile p JOIN users u ON u.id = p.user_id WHERE p.user_id = :viewerUserId'
		);
		return row
			? {
					name: row.name,
					role: row.role as ProfileRole,
					roleOther: row.role_other,
					codingLevel: row.coding_level as CodingLevel,
					language: row.language,
					updatedAt: row.updated_at
				}
			: null;
	}

	async save(profile: Omit<UserProfile, 'name'>): Promise<void> {
		await run(
			this.db,
			`INSERT INTO user_profile (user_id, role, role_other, coding_level, language, updated_at)
			 VALUES (:viewerUserId, :role, :roleOther, :codingLevel, :language, :updatedAt)
			 ON CONFLICT(user_id) DO UPDATE SET role = :role, role_other = :roleOther,
			 coding_level = :codingLevel, language = :language, updated_at = :updatedAt`,
			{
				role: profile.role,
				roleOther: profile.roleOther,
				codingLevel: profile.codingLevel,
				language: profile.language,
				updatedAt: profile.updatedAt
			}
		);
	}
}
