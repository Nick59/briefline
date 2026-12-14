import { runOperation } from '#lib/shared/lib/run-operation.ts';
import { MAPPING_KEYS, type MappingKey } from '#lib/shared/domain/constants.ts';
import { suggestMapping } from '#lib/shared/domain/status-mapping.ts';
import type {
	StatusMapping,
	TeamTicketing,
	TicketingConnection,
	TicketingProject,
	TicketingState,
	TicketProviderInfo
} from '#lib/shared/domain/types.ts';

export const NONE = 'none';

export interface TicketingInputs {
	teamId: string;
	ticketing: TeamTicketing;
	providers: TicketProviderInfo[];
	connections: TicketingConnection[];
}

export class TicketingFormModel {
	connectionId = $state(NONE);
	target = $state<Record<string, string>>({});
	selection = $state<Partial<Record<MappingKey, string>>>({});
	autoSync = $state(true);
	autoPull = $state(false);
	pullMinutes = $state('10');
	busy = $state(false);
	states = $state<TicketingState[]>([]);
	loadingStates = $state(false);
	statesError = $state<string | null>(null);
	projects = $state<TicketingProject[]>([]);
	projectsError = $state<string | null>(null);

	#loadToken = 0;
	#projectsToken = 0;
	readonly #inputs: () => TicketingInputs;

	constructor(inputs: () => TicketingInputs) {
		this.#inputs = inputs;
	}

	get connection() {
		return this.#inputs().connections.find((c) => c.id === this.connectionId);
	}

	get provider() {
		return this.#inputs().providers.find((p) => p.id === this.connection?.provider);
	}

	get fields() {
		return this.provider?.settings.filter((s) => s.scope === 'project') ?? [];
	}

	get connectionOptions() {
		const { connections, providers } = this.#inputs();
		return [
			{ value: NONE, label: 'None' },
			...connections.map((c) => ({
				value: c.id,
				label: `${c.name} · ${providers.find((p) => p.id === c.provider)?.label ?? c.provider}`
			}))
		];
	}

	/** Resets the form fields from the saved team settings. */
	sync() {
		const { ticketing } = this.#inputs();
		this.connectionId = ticketing.connectionId ?? NONE;
		this.target = { ...ticketing.target };
		this.selection = Object.fromEntries(
			Object.entries(ticketing.statusMapping).map(([key, state]) => [key, state.id])
		);
		this.autoSync = ticketing.autoSync;
		this.autoPull = ticketing.autoPull;
		this.pullMinutes = String(ticketing.pullMinutes);
	}

	clearTarget() {
		this.target = {};
		this.selection = {};
	}

	async loadStates() {
		const { connection, provider } = this;
		if (!connection || !provider?.supportsStates) {
			this.states = [];
			this.statesError = null;
			return;
		}
		const missing = this.fields.find((f) => f.required && !this.target[f.name]?.trim());
		if (missing) {
			this.states = [];
			this.statesError = `Fill in ${missing.label} to load the states.`;
			return;
		}
		const token = ++this.#loadToken;
		this.loadingStates = true;
		this.statesError = null;
		const outcome = await runOperation<TicketingState[]>(
			'list_ticketing_states',
			{
				team: this.#inputs().teamId,
				connectionId: connection.id,
				target: this.#cleanTarget()
			},
			{ refresh: false, silent: true }
		);
		if (token !== this.#loadToken) return;
		this.loadingStates = false;
		if (outcome.ok) this.states = outcome.result;
		else {
			this.states = [];
			this.statesError = outcome.message;
		}
	}

	async loadProjects() {
		this.projects = [];
		this.projectsError = null;
		const { connection, provider } = this;
		if (!connection || !provider?.supportsProjects) return;
		const token = ++this.#projectsToken;
		const outcome = await runOperation<TicketingProject[]>(
			'list_ticketing_projects',
			{ connection: connection.id },
			{ refresh: false, silent: true }
		);
		if (token !== this.#projectsToken) return;
		if (outcome.ok) this.projects = outcome.result;
		else this.projectsError = outcome.message;
	}

	projectOptions(current: string | undefined) {
		const options = this.projects.map((p) => ({
			value: p.id,
			label: `${p.name} · ${p.identifier}`
		}));
		return current && !this.projects.some((p) => p.id === current)
			? [{ value: current, label: current }, ...options]
			: options;
	}

	suggest() {
		this.selection = Object.fromEntries(
			Object.entries(suggestMapping(this.states)).map(([key, state]) => [key, state.id])
		);
	}

	#cleanTarget() {
		const known = this.fields.map((f) => f.name);
		return Object.fromEntries(
			Object.entries(this.target).filter(([k, v]) => known.includes(k) && v?.trim())
		);
	}

	#buildMapping(): StatusMapping {
		const saved = this.#inputs().ticketing.statusMapping;
		const mapping: StatusMapping = {};
		for (const key of MAPPING_KEYS) {
			const id = this.selection[key];
			if (!id) continue;
			const name = this.states.find((s) => s.id === id)?.name ?? saved[key]?.name ?? id;
			mapping[key] = { id, name };
		}
		return mapping;
	}

	async submit(event: SubmitEvent) {
		event.preventDefault();
		const { connection, provider } = this;
		const team = this.#inputs().teamId;
		this.busy = true;
		await (connection
			? runOperation(
					'configure_team_ticketing',
					{
						team,
						connectionId: connection.id,
						target: this.#cleanTarget(),
						statusMapping: provider?.supportsStates ? this.#buildMapping() : {},
						autoSync: this.autoSync,
						autoPull: provider?.supportsPull ? this.autoPull : false,
						pullMinutes: Number(this.pullMinutes)
					},
					{ success: 'Ticketing saved' }
				)
			: runOperation('clear_team_ticketing', { team }, { success: 'Ticketing saved' }));
		this.busy = false;
	}
}
