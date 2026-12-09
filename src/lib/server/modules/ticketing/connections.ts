import {
	createTicketingConnectionSchema,
	updateTicketingConnectionSchema,
	type CreateTicketingConnectionInput,
	type UpdateTicketingConnectionInput
} from '#lib/shared/domain/schemas.ts';
import type {
	Project,
	TicketingConnection,
	TicketingProject,
	TicketingState
} from '#lib/shared/domain/types.ts';
import type { SecretBox } from '../../crypto/secrets.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { ConflictError, InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireTeam, type PersonalTeamLookup } from '../../core/lookup.ts';
import { viewerTeams } from '../../core/viewer.ts';
import { transaction } from '../../db/connection.ts';
import type { TicketingRepositories } from './repositories.ts';
import type { StoredConnection } from './connection-repository.ts';
import {
	encryptHeaders,
	encryptSecret,
	isUnreadable,
	readHeaders,
	readSecret,
	storedHeaders
} from './connection-secrets.ts';
import { asProviderFailure, requireProvider, validateFields } from './connection-validation.ts';
import type { ProviderContext, TicketProvider } from './provider.ts';
import type { TicketProviderRegistry } from './registry.ts';

export interface ConnectionOptions {
	env: Record<string, string | undefined>;
	fetch: typeof fetch;
}

export interface ResolvedConnection {
	connection: StoredConnection;
	provider: TicketProvider;
	context: ProviderContext;
}

export class TicketingConnectionService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: Pick<TicketingRepositories, 'connections' | 'teamTicketing'>,
		private readonly personalTeam: PersonalTeamLookup,
		private readonly registry: TicketProviderRegistry,
		private readonly secrets: SecretBox,
		private readonly options: ConnectionOptions
	) {}

	/** False when BRIEFLINE_SECRET_KEY is missing, so API keys cannot be saved. */
	get secretsAvailable(): boolean {
		return this.secrets.available;
	}

	async list(): Promise<TicketingConnection[]> {
		const usage = await this.repos.connections.usage();
		return (await this.repos.connections.list()).map((c) => this.#toView(c, usage.get(c.id) ?? []));
	}

	async get(id: string): Promise<TicketingConnection> {
		const connection = await this.#require(id);
		return this.#toView(connection, (await this.repos.connections.usage()).get(id) ?? []);
	}

	async create(input: CreateTicketingConnectionInput): Promise<TicketingConnection> {
		const data = createTicketingConnectionSchema.parse(input);
		const provider = this.#provider(data.provider);
		const timestamp = now();
		const connection: StoredConnection = {
			id: newId(),
			teamId: await requireTeam(this.personalTeam, data.teamId),
			name: data.name,
			provider: provider.id,
			settings: validateFields(provider, 'connection', data.settings),
			secretCiphertext: data.secret ? encryptSecret(this.secrets, data.secret) : null,
			headersCiphertext: encryptHeaders(this.secrets, provider, data.headers ?? [], []),
			createdAt: timestamp,
			updatedAt: timestamp
		};
		await this.repos.connections.insert(connection);
		return await this.get(connection.id);
	}

	async update(id: string, input: UpdateTicketingConnectionInput): Promise<TicketingConnection> {
		const data = updateTicketingConnectionSchema.parse(input);
		if (data.secret && data.clearSecret)
			throw new InvalidInputError('Send either a new secret or clearSecret, not both');
		return await transaction(this.deps.db, async () => {
			const current = await this.#require(id, true);
			const provider = this.#provider(current.provider);
			let secretCiphertext = current.secretCiphertext;
			if (data.clearSecret) secretCiphertext = null;
			else if (data.secret) secretCiphertext = encryptSecret(this.secrets, data.secret);

			const headersCiphertext = data.headers
				? encryptHeaders(this.secrets, provider, data.headers, readHeaders(this.secrets, current))
				: current.headersCiphertext;

			await this.repos.connections.update({
				...current,
				name: data.name ?? current.name,
				settings: data.settings
					? validateFields(provider, 'connection', data.settings)
					: current.settings,
				secretCiphertext,
				headersCiphertext,
				updatedAt: now()
			});
			return await this.get(id);
		});
	}

	async delete(id: string) {
		await transaction(this.deps.db, async () => {
			// Configuring a team takes the same lock, so the check below cannot go stale.
			const connection = await this.#require(id, true);
			if (await this.repos.teamTicketing.usesConnection(id)) {
				throw new ConflictError(
					`Connection '${connection.name}' is used for the ticketing sync of its team. Disconnect it there first.`
				);
			}
			await this.repos.connections.delete(id);
		});
	}

	async test(id: string): Promise<{ ok: boolean; message: string }> {
		const connection = await this.#require(id);
		try {
			const { provider, context } = this.resolve(connection, {});
			await provider.testConnection(context);
			return { ok: true, message: 'Connection works' };
		} catch (error) {
			return { ok: false, message: asProviderFailure(error).message };
		}
	}

	/** States of the team's connection. A connection or target not yet saved can be passed to preview it. */
	async listStates(
		teamId: string,
		override: { connectionId?: string; target?: Record<string, string> } = {}
	): Promise<TicketingState[]> {
		const teams = viewerTeams();
		if (teams && !teams.includes(teamId)) throw new NotFoundError('Team', teamId);
		const saved = await this.repos.teamTicketing.find(teamId);
		const connectionId = override.connectionId ?? saved?.connectionId;
		if (!connectionId) throw new InvalidInputError('Select a ticketing connection first');
		try {
			const { provider, context } = this.resolve(
				await this.#require(connectionId),
				override.target ?? saved?.target ?? {}
			);
			if (!provider.supportsStates) return [];
			return await provider.listStates(context);
		} catch (error) {
			throw asProviderFailure(error);
		}
	}

	/** Projects of the external system behind a connection, for picking the project target. */
	async listProjects(connectionId: string): Promise<TicketingProject[]> {
		try {
			const { provider, context } = this.resolve(await this.#require(connectionId), {});
			if (!provider.listProjects) return [];
			return await provider.listProjects(context);
		} catch (error) {
			throw asProviderFailure(error);
		}
	}

	/** The provider and request context for a project, or null when it has no connection. */
	async forProject(project: Project): Promise<ResolvedConnection | null> {
		const id = project.ticketing.connectionId;
		const connection = id && (await this.repos.connections.find(id));
		return connection ? this.resolve(connection, project.ticketing.target) : null;
	}

	resolve(connection: StoredConnection, target: Record<string, string>): ResolvedConnection {
		const provider = this.#provider(connection.provider);
		const { value: secret } = readSecret(this.secrets, connection);
		return {
			connection,
			provider,
			context: {
				settings: { ...connection.settings, ...target },
				secret,
				headers: storedHeaders(this.secrets, connection),
				env: this.options.env,
				fetch: this.options.fetch
			}
		};
	}

	#toView(
		connection: StoredConnection,
		usedBy: TicketingConnection['usedBy']
	): TicketingConnection {
		const stored = Boolean(connection.secretCiphertext) && this.secrets.available;
		return {
			id: connection.id,
			teamId: connection.teamId,
			name: connection.name,
			provider: connection.provider,
			settings: connection.settings,
			hasSecret: Boolean(connection.secretCiphertext),
			secretUnreadable: isUnreadable(this.secrets, connection.secretCiphertext),
			headersUnreadable: readHeaders(this.secrets, connection) === null,
			secretSource: stored ? 'stored' : 'none',
			headers: (readHeaders(this.secrets, connection) ?? []).map(({ name }) => ({
				name,
				hasValue: true
			})),
			usedBy,
			createdAt: connection.createdAt,
			updatedAt: connection.updatedAt
		};
	}

	async #require(id: string, lock: boolean | 'share' = false): Promise<StoredConnection> {
		const connection = await this.repos.connections.find(id, lock);
		if (!connection) throw new NotFoundError('Ticketing connection', id);
		return connection;
	}

	#provider(id: string): TicketProvider {
		return requireProvider(this.registry, id);
	}
}
