import { profileGuidance } from '#lib/shared/domain/profile-guidance.ts';
import { userProfileSchema, type UserProfileInput } from '#lib/shared/domain/schemas.ts';
import type { UserProfile, UserProfileView } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { transaction } from '../../db/connection.ts';
import { currentViewer } from '../../core/viewer.ts';
import type { UserService } from '../users/service.ts';
import { now } from '../../core/ids.ts';
import type { ProfileRepository } from './repository.ts';

export class ProfileService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly repo: ProfileRepository,
		private readonly users: UserService
	) {}

	async get(): Promise<UserProfile | null> {
		return await this.repo.get();
	}

	async view(): Promise<UserProfileView> {
		const profile = await this.get();
		return { profile, guidance: profile ? profileGuidance(profile) : null };
	}

	async update(input: UserProfileInput): Promise<UserProfileView> {
		const data = userProfileSchema.parse(input);
		await transaction(this.deps.db, async () => {
			if (data.name && data.name !== currentViewer().name) await this.users.rename(data.name);
			await this.repo.save({
				role: data.role,
				roleOther: data.role === 'other' ? data.roleOther || null : null,
				codingLevel: data.codingLevel,
				language: data.language || null,
				updatedAt: now()
			});
		});
		return await this.view();
	}
}
