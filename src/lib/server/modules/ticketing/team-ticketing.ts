import {
	configureTeamTicketingSchema,
	type ConfigureTeamTicketingInput
} from '#lib/shared/domain/schemas.ts';
import type { TeamTicketing } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { ForbiddenError, InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import { currentViewer, isSystem } from '../../core/viewer.ts';
import { transaction } from '../../db/connection.ts';
import type { TicketingRepositories } from './repositories.ts';
import { requireProvider, validateFields } from './connection-validation.ts';
import type { TicketProviderRegistry } from './registry.ts';

/** Identity's answer to "what is this user's role in this team". */
export type TeamRoleLookup = (teamId: string, userId: string) => Promise<string | undefined>;

const NONE: TeamTicketing = {
	connectionId: null,
	provider: null,
	target: {},
	statusMapping: {},
	autoSync: true,
	autoPull: false,
	pullMinutes: 10
};

/** The one ticketing sync of a team: every project of the team pushes to and pulls from it. */
export class TeamTicketingService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: Pick<TicketingRepositories, 'connections' | 'teamTicketing'>,
		private readonly teamRole: TeamRoleLookup,
		private readonly registry: TicketProviderRegistry
	) {}

	/** Any member may read it. A team without ticketing returns a config with a null connection. */
	async get(teamId: string): Promise<TeamTicketing> {
		await this.#role(teamId);
		return (await this.repos.teamTicketing.find(teamId)) ?? NONE;
	}

	async configure(teamId: string, input: ConfigureTeamTicketingInput): Promise<TeamTicketing> {
		const data = configureTeamTicketingSchema.parse(input);
		return await transaction(this.deps.db, async () => {
			await this.#owner(teamId);
			// Shared, so deleting the connection waits for this link to commit.
			const connection = await this.repos.connections.find(data.connectionId, 'share');
			if (!connection) throw new NotFoundError('Ticketing connection', data.connectionId);
			if (connection.teamId !== teamId)
				throw new InvalidInputError('A team can only use a connection of its own');
			const provider = requireProvider(this.registry, connection.provider);
			if (!provider.supportsStates && Object.keys(data.statusMapping).length)
				throw new InvalidInputError(`${provider.label} has no states to map`);
			const config: TeamTicketing = {
				connectionId: connection.id,
				provider: provider.id,
				target: validateFields(provider, 'project', data.target),
				statusMapping: data.statusMapping,
				autoSync: data.autoSync,
				autoPull: data.autoPull,
				pullMinutes: data.pullMinutes
			};
			await this.repos.teamTicketing.upsert(teamId, config, now());
			return config;
		});
	}

	async clear(teamId: string): Promise<void> {
		await transaction(this.deps.db, async () => {
			await this.#owner(teamId);
			await this.repos.teamTicketing.delete(teamId);
		});
	}

	async #role(teamId: string): Promise<string> {
		// Seeding runs as the system, which has no user to look up.
		if (isSystem()) return 'owner';
		const role = await this.teamRole(teamId, currentViewer().userId);
		if (!role) throw new NotFoundError('Team', teamId);
		return role;
	}

	async #owner(teamId: string) {
		if ((await this.#role(teamId)) !== 'owner')
			throw new ForbiddenError('Only the team owner can do that');
	}
}
