import { runOperation } from '#lib/shared/lib/run-operation.ts';
import type { TicketingConnection, TicketProviderInfo } from '#lib/shared/domain/types.ts';

export interface ConnectionTeam {
	id: string;
	name: string;
	isPersonal: boolean;
}

export interface ConnectionInputs {
	teams: ConnectionTeam[];
	providers: TicketProviderInfo[];
	connection?: TicketingConnection;
}

export class ConnectionForm {
	open = $state(false);
	providerId = $state('');
	name = $state('');
	settings = $state<Record<string, string>>({});
	secret = $state('');
	headers = $state<{ name: string; value: string; saved: boolean }[]>([]);
	busy = $state(false);
	chosenTeam = $state<string | null>(null);

	readonly #inputs: () => ConnectionInputs;

	constructor(inputs: () => ConnectionInputs) {
		this.#inputs = inputs;
	}

	get connection() {
		return this.#inputs().connection;
	}

	get provider() {
		return this.#inputs().providers.find((p) => p.id === this.providerId);
	}

	get fields() {
		return this.provider?.settings.filter((s) => s.scope === 'connection') ?? [];
	}

	get teams() {
		return this.#inputs().teams;
	}

	// Teams come personal first, so the default is the personal team.
	get team() {
		return this.chosenTeam ?? this.teams[0]?.id ?? '';
	}

	get teamOptions() {
		return this.teams.map((t) => ({
			value: t.id,
			label: t.isPersonal ? `${t.name} (personal)` : t.name
		}));
	}

	get providerOptions() {
		return this.#inputs().providers.map((p) => ({ value: p.id, label: p.label }));
	}

	reset() {
		const { connection, providers } = this.#inputs();
		this.providerId = connection?.provider ?? providers[0]?.id ?? '';
		this.name = connection?.name ?? '';
		this.settings = { ...connection?.settings };
		this.secret = '';
		this.chosenTeam = null;
		this.headers = (connection?.headers ?? []).map((h) => ({
			name: h.name,
			value: '',
			saved: true
		}));
	}

	addHeader() {
		this.headers = [...this.headers, { name: '', value: '', saved: false }];
	}

	removeHeader(index: number) {
		this.headers = this.headers.filter((_, i) => i !== index);
	}

	#cleanHeaders() {
		return this.headers
			.filter((h) => h.name.trim())
			.map((h) => ({ name: h.name.trim(), ...(h.value ? { value: h.value } : {}) }));
	}

	#cleanSettings() {
		const known = this.fields.map((f) => f.name);
		return Object.fromEntries(
			Object.entries(this.settings).filter(([k, v]) => known.includes(k) && v)
		);
	}

	async submit(event: SubmitEvent) {
		event.preventDefault();
		const { connection } = this.#inputs();
		this.busy = true;
		const payload = {
			name: this.name,
			settings: this.#cleanSettings(),
			headers: this.#cleanHeaders(),
			...(this.secret ? { secret: this.secret } : {})
		};
		const outcome = connection
			? await runOperation(
					'update_ticketing_connection',
					{ connection: connection.id, ...payload },
					{ success: 'Connection saved' }
				)
			: await runOperation(
					'create_ticketing_connection',
					{ ...payload, teamId: this.team || undefined, provider: this.providerId },
					{ success: 'Connection created' }
				);
		this.busy = false;
		if (outcome.ok) this.open = false;
	}

	async clearSecret() {
		const { connection } = this.#inputs();
		if (!connection) return;
		this.busy = true;
		await runOperation(
			'update_ticketing_connection',
			{ connection: connection.id, clearSecret: true },
			{ success: 'API key removed' }
		);
		this.busy = false;
	}
}
