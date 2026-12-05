import { inviteMaxUsesSchema, teamNameSchema } from '#lib/shared/domain/schemas.ts';
import { hashToken, newToken } from '../../auth/sessions.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import {
	ConflictError,
	ForbiddenError,
	InvalidInputError,
	InviteInvalidError,
	NotFoundError
} from '../../core/errors.ts';
import { newId } from '../../core/ids.ts';
import { currentViewer } from '../../core/viewer.ts';
import { requireProject, type PlanningLookup } from '../planning/lookup.ts';
import { transaction } from '../../db/connection.ts';
import type { IdentityRepositories } from '../identity/repositories.ts';
import type { ProjectService } from '../projects/service.ts';
import type { Invite } from './invite-repository.ts';
import type { Team, TeamMember } from './repository.ts';

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface TeamSummary extends Team {
	memberCount: number;
}

export interface TeamDetail {
	team: Team;
	members: TeamMember[];
	/** Only the owner sees invites. */
	invites: Invite[];
}

/**
 * Team management for people signed in to the dashboard. It is deliberately not an operation:
 * an OAuth token held by an agent must not be able to change who belongs to a team.
 */
export class TeamService {
	readonly #clock: () => number;
	readonly #listeners = new Set<() => void>();

	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: Pick<IdentityRepositories, 'teams' | 'invites'>,
		private readonly planning: PlanningLookup,
		private readonly projects: Pick<ProjectService, 'setTeam'>,
		clock: () => number = Date.now
	) {
		this.#clock = clock;
	}

	/** Told after a commit that changed who belongs to which team, so open live streams refresh what they may see. */
	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	async #membershipChanged() {
		await this.deps.db.afterCommit(() => this.#listeners.forEach((listener) => listener()));
	}

	#iso = () => new Date(this.#clock()).toISOString();

	async list(): Promise<TeamSummary[]> {
		const teams = await this.repos.teams.teamsOf(currentViewer().userId);
		const counts = await this.repos.teams.memberCounts(teams.map((t) => t.id));
		return teams.map((team) => ({ ...team, memberCount: counts.get(team.id) ?? 1 }));
	}

	async get(teamId: string): Promise<TeamDetail> {
		const { teams, invites } = this.repos;
		const team = await this.#member(teamId);
		return {
			team,
			members: await teams.members(teamId),
			invites:
				team.role === 'owner' && !team.isPersonal
					? await invites.listActive(teamId, this.#iso())
					: []
		};
	}

	async create(rawName: string): Promise<Team> {
		const name = teamNameSchema.parse(rawName);
		const { teams } = this.repos;
		const at = this.#iso();
		return await transaction(this.deps.db, async () => {
			const id = newId();
			await teams.insert({ id, name, isPersonal: false, createdAt: at });
			await teams.addMember(id, currentViewer().userId, 'owner', at);
			await this.#membershipChanged();
			return { id, name, isPersonal: false, role: 'owner' };
		});
	}

	async rename(teamId: string, rawName: string): Promise<void> {
		const name = teamNameSchema.parse(rawName);
		await transaction(this.deps.db, async () => {
			const team = await this.#owned(teamId);
			if (team.isPersonal) throw new ConflictError('A personal team is named after you');
			await this.repos.teams.rename(teamId, name);
		});
	}

	/** Returns the raw token once; only its hash is stored. */
	async createInvite(teamId: string, rawMaxUses: number | null = null): Promise<string> {
		const maxUses = inviteMaxUsesSchema.parse(rawMaxUses);
		return await transaction(this.deps.db, async () => {
			const team = await this.#owned(teamId);
			this.#notPersonal(team, 'invite people to');
			const token = newToken();
			await this.repos.invites.insert({
				tokenHash: hashToken(token),
				teamId,
				createdBy: currentViewer().userId,
				expiresAt: new Date(this.#clock() + INVITE_TTL_MS).toISOString(),
				maxUses,
				createdAt: this.#iso()
			});
			return token;
		});
	}

	async revokeInvite(teamId: string, inviteId: string): Promise<void> {
		await transaction(this.deps.db, async () => {
			await this.#owned(teamId);
			if (!(await this.repos.invites.revoke(teamId, inviteId, this.#iso())))
				throw new NotFoundError('Invite', inviteId);
		});
	}

	async removeMember(teamId: string, userId: string): Promise<void> {
		await transaction(this.deps.db, async () => {
			const team = await this.#owned(teamId);
			this.#notPersonal(team, 'remove people from');
			if (userId === currentViewer().userId)
				throw new ConflictError('The owner cannot leave the team: transfer ownership first');
			if (!(await this.repos.teams.roleOf(teamId, userId)))
				throw new NotFoundError('Member', userId);
			await this.repos.teams.removeMember(teamId, userId);
			await this.#membershipChanged();
		});
	}

	async leave(teamId: string): Promise<void> {
		await transaction(this.deps.db, async () => {
			const team = await this.#member(teamId, true);
			this.#notPersonal(team, 'leave');
			if (team.role === 'owner')
				throw new ConflictError('The owner cannot leave the team: transfer ownership first');
			await this.repos.teams.removeMember(teamId, currentViewer().userId);
			await this.#membershipChanged();
		});
	}

	async transfer(teamId: string, userId: string): Promise<void> {
		const { teams } = this.repos;
		await transaction(this.deps.db, async () => {
			const team = await this.#owned(teamId);
			this.#notPersonal(team, 'transfer');
			if (userId === currentViewer().userId)
				throw new InvalidInputError('You already own this team');
			if (!(await teams.roleOf(teamId, userId))) throw new NotFoundError('Member', userId);
			await teams.setRole(teamId, userId, 'owner');
			await teams.setRole(teamId, currentViewer().userId, 'member');
		});
	}

	async delete(teamId: string): Promise<void> {
		const { teams } = this.repos;
		await transaction(this.deps.db, async () => {
			const team = await this.#owned(teamId);
			this.#notPersonal(team, 'delete');
			if ((await teams.countProjects(teamId)) > 0)
				throw new ConflictError('Move or delete the projects of this team first');
			if ((await teams.countConnections(teamId)) > 0)
				throw new ConflictError('Delete the ticketing connections of this team first');
			await teams.delete(teamId);
			await this.#membershipChanged();
		});
	}

	/** Moves a project with everything in it. Only the owner of its team may, and only into a team they belong to. */
	async moveProject(projectIdOrKey: string, targetTeamId: string): Promise<void> {
		const { events } = this.deps;
		const { repos } = this;
		await transaction(this.deps.db, async () => {
			const project = await requireProject(this.planning, projectIdOrKey, true);
			const viewer = currentViewer();
			const source = await this.#owned(project.teamId);
			if ((await repos.teams.roleOf(targetTeamId, viewer.userId)) === undefined)
				throw new NotFoundError('Team', targetTeamId);
			if (source.id === targetTeamId) return;
			if (project.ticketing.connectionId)
				throw new ConflictError('Unlink the ticketing connection before moving the project');
			await this.projects.setTeam(project.id, targetTeamId);
			await events.emit({
				type: 'project.updated',
				projectId: project.id,
				epicId: null,
				taskId: null,
				actor: viewer.name,
				data: { name: project.name }
			});
		});
	}

	/** The team an invite link leads to, or null when the link is unusable. Needs no sign-in. */
	async inviteTeam(token: string): Promise<{ id: string; name: string } | null> {
		return (await this.repos.invites.usableTeam(hashToken(token), this.#iso())) ?? null;
	}

	/** Adds the signed-in user to the team behind the link. Joining twice uses the link once. */
	async join(token: string): Promise<string> {
		const { teams, invites } = this.repos;
		const tokenHash = hashToken(token);
		const userId = currentViewer().userId;
		return await transaction(this.deps.db, async () => {
			const teamId = await invites.teamIdOf(tokenHash);
			if (!teamId) throw new InviteInvalidError();
			if (!(await teams.addMemberIfAbsent(teamId, userId, this.#iso()))) return teamId;
			// Failing here rolls the membership back with it.
			if (!(await invites.consume(tokenHash, this.#iso()))) throw new InviteInvalidError();
			await this.#membershipChanged();
			return teamId;
		});
	}

	/** With `lock`, the team row is held until the transaction ends, so the role read here cannot go stale. */
	async #member(teamId: string, lock = false) {
		const find = async () =>
			(await this.repos.teams.teamsOf(currentViewer().userId)).find((t) => t.id === teamId);
		// A non-member never reaches the row lock.
		let team = await find();
		if (!team) throw new NotFoundError('Team', teamId);
		if (lock) {
			await this.repos.teams.lock(teamId);
			team = await find();
			if (!team) throw new NotFoundError('Team', teamId);
		}
		return team;
	}

	/** Must run inside a transaction. */
	async #owned(teamId: string) {
		const team = await this.#member(teamId, true);
		if (team.role !== 'owner') throw new ForbiddenError('Only the team owner can do that');
		return team;
	}

	#notPersonal(team: Team, action: string) {
		if (team.isPersonal) throw new ConflictError(`You cannot ${action} a personal team`);
	}
}
