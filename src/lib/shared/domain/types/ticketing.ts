import type { MappingKey, SyncJobStatus } from '../constants.ts';
import type { ISODate } from './common.ts';

export interface MappedState {
	id: string;
	name: string;
}

export type StatusMapping = Partial<Record<MappingKey, MappedState>>;

/** The ticketing sync of a team. A project shows the one of its team, with a null connection when the team has none. */
export interface TeamTicketing {
	connectionId: string | null;
	/** Provider of the selected connection. */
	provider: string | null;
	/** Target-level provider fields, such as a Plane project id. */
	target: Record<string, string>;
	statusMapping: StatusMapping;
	autoSync: boolean;
	autoPull: boolean;
	pullMinutes: 5 | 10;
}

export type SecretSource = 'stored' | 'none';

/** A custom header of a connection. Only the name is exposed; the value is stored encrypted. */
export interface TicketingConnectionHeader {
	name: string;
	hasValue: boolean;
}

/** A configured account in an external ticketing system. The secret itself is never exposed. */
export interface TicketingConnection {
	id: string;
	teamId: string;
	name: string;
	provider: string;
	settings: Record<string, string>;
	/** True when an encrypted API key is stored for this connection. */
	hasSecret: boolean;
	secretSource: SecretSource;
	/** An API key is stored but cannot be decrypted: the server secret key changed or is missing. */
	secretUnreadable: boolean;
	/** Custom headers are stored but cannot be decrypted. `headers` is empty in that case. */
	headersUnreadable: boolean;
	headers: TicketingConnectionHeader[];
	usedBy: { key: string; name: string }[];
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface TicketingState {
	id: string;
	name: string;
	group?: string;
}

export interface SyncJob {
	id: string;
	projectId: string;
	epicId: string | null;
	taskId: string | null;
	provider: string;
	operation: string;
	payload: Record<string, unknown>;
	status: SyncJobStatus;
	attempts: number;
	lastError: string | null;
	/** Non-fatal remark about a successful push, e.g. that a mapped state was missing. */
	message: string | null;
	createdAt: ISODate;
	updatedAt: ISODate;
}

export interface ProviderSetting {
	name: string;
	label: string;
	required: boolean;
	/** connection: shared by every project using the connection; project: set per project. */
	scope: 'connection' | 'project';
	placeholder?: string;
	help?: string;
	/** The value can be picked from the external system's projects (list_ticketing_projects). */
	picker?: 'projects';
}

export interface TicketingProject {
	id: string;
	name: string;
	identifier: string;
}

export interface TicketProviderInfo {
	id: string;
	label: string;
	description: string;
	settings: ProviderSetting[];
	/** Label of the API key field, or null when the provider needs no secret. */
	secretLabel: string | null;
	/** False when the provider has no states that Briefline statuses can map to. */
	supportsStates: boolean;
	/** True when the provider can list its projects for the project target field. */
	supportsProjects: boolean;
	/** True when the provider can read a ticket back, so changes can be pulled. */
	supportsPull: boolean;
}
