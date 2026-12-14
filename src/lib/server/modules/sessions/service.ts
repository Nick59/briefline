import { z } from 'zod';
import type { Activity, Page, SessionSummary } from '#lib/shared/domain/types.ts';
import { ANONYMOUS_ACTORS, isHumanActor } from '#lib/shared/domain/actors.ts';
import { PRESENCE_OFFLINE_MS, PRESENCE_ONLINE_MS } from '#lib/shared/domain/constants.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import { requireProject, type PlanningLookup } from '../planning/lookup.ts';
import { advisoryLock, transaction } from '../../db/connection.ts';
import { currentSessionId } from '../../core/request-context.ts';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../activity/constants.ts';
import type { ActivityService, Paging } from '../activity/service.ts';
import type { AgentsRepositories } from '../agents/repositories.ts';
import type { ClientInfo } from './repository.ts';

export const MAX_SUMMARY_LENGTH = 20_000;
export const summarySchema = z.string().max(MAX_SUMMARY_LENGTH);

export const MEANWHILE_MAX = 20;

export interface Meanwhile {
	items: Pick<Activity, 'actor' | 'source' | 'message' | 'target' | 'createdAt'>[];
	andMore: number;
}

export interface SessionListQuery extends Paging {
	actor?: string;
	includeEmpty?: boolean;
}

export interface SessionDetail {
	session: SessionSummary;
	activity: Page<Activity>;
}

export interface LastSessionQuery extends Paging {
	project?: string;
	actor?: string;
}

export class SessionService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly repos: Pick<AgentsRepositories, 'activity' | 'sessions'>,
		private readonly activity: ActivityService,
		private readonly planning: PlanningLookup
	) {}

	/** Creates a session and returns its id. An existing id is left as it is. */
	async start(actor: string, client: ClientInfo = {}, id = newId()): Promise<string> {
		await this.#insert(id, actor, now(), client);
		return id;
	}

	/** Records that the session made a request, creating it first when the id is unknown. False when the id is another user's. */
	async touch(id: string, actor: string): Promise<boolean> {
		const { sessions } = this.repos;
		const at = now();
		if (!(await sessions.exists(id))) await this.#insert(id, actor, at);
		return await sessions.touch(id, at);
	}

	/** The actor a session acts as: its registered agent name, or the distinct one it was given. */
	async actorOf(id: string): Promise<string | null> {
		return await this.repos.sessions.actorOf(id);
	}

	/** Names the current MCP session as an agent (default `agent`); a name held by an online session gets the lowest free `-<n>` suffix; an away or offline holder is ended by the claim. */
	async register(input: { repo: string; name?: string; role?: string }) {
		const { repos } = this;
		const id = currentSessionId();
		if (!id)
			throw new InvalidInputError(
				'This call is not part of an agent session. Call register_agent over MCP after initialize.'
			);
		const kept = (await repos.sessions.find(id))?.name;
		const { agent, name } = await this.#withNameLock(() =>
			this.#claim(id, input.repo, input.name ?? kept ?? 'agent', input.role ?? null)
		);
		return { agent, repo: input.repo, name, role: input.role ?? null, session: id };
	}

	/** The stored name keeps its `-<n>` suffix: a suffix cannot be told from a name that ends in a number. */
	async #insert(id: string, actor: string, at: string, client: ClientInfo = {}) {
		const { sessions } = this.repos;
		const [, repo, name] = actor.match(/^([\w.-]{1,100}):([\w.-]{1,40})$/) ?? [];
		if (!repo || this.#isPerson(actor)) {
			await sessions.insert(id, actor, at, client);
			return;
		}
		await this.#withNameLock(async () => {
			await sessions.insert(id, actor, at, client);
			await this.#claim(id, repo, name, null);
		});
	}

	/** Checking that a name is free and taking it must not interleave with another claim. */
	async #withNameLock<T>(fn: () => Promise<T>): Promise<T> {
		return await transaction(this.deps.db, async () => {
			await advisoryLock(this.deps.db, 'agent-names');
			return await fn();
		});
	}

	#isPerson(actor: string) {
		return ANONYMOUS_ACTORS.has(actor) || isHumanActor(actor);
	}

	async #claim(id: string, repo: string, name: string, role: string | null) {
		const { repos } = this;
		const base = `${repo.split('/').pop()}:${name}`;
		let n = 1;
		while (await this.#held(n === 1 ? base : `${base}-${n}`, id, PRESENCE_ONLINE_MS)) n++;
		const agent = n === 1 ? base : `${base}-${n}`;
		const stored = agent.slice(agent.indexOf(':') + 1);
		await repos.sessions.endHolders(agent, id, now());
		await repos.sessions.register(id, agent, { repo, name: stored, role });
		await repos.sessions.setCursor(id, await repos.activity.head());
		return { agent, name: stored };
	}

	/** What other actors did since the session's last response; null when nothing, or on the first call. */
	async meanwhile(id: string, actor: string): Promise<Meanwhile | null> {
		const { activity, sessions } = this.repos;
		const cursor = await sessions.cursor(id);
		await sessions.setCursor(id, await activity.head());
		if (cursor === null) return null;
		const page = await activity.list({
			sinceSeq: cursor + 1,
			excludeSelf: { agent: actor },
			ascending: true,
			limit: MEANWHILE_MAX
		});
		if (page.items.length === 0) return null;
		return {
			items: page.items.map(({ actor, source, message, target, createdAt }) => ({
				actor,
				source,
				message,
				target,
				createdAt
			})),
			andMore: page.total - page.items.length
		};
	}

	async registrations() {
		return await this.repos.sessions.registrations();
	}

	async #held(actor: string, exceptId: string | null, withinMs = PRESENCE_OFFLINE_MS) {
		const cutoff = new Date(Date.now() - withinMs).toISOString();
		return await this.repos.sessions.actorHeld(actor, exceptId, cutoff);
	}

	async end(id: string) {
		await this.repos.sessions.end(id, now());
	}

	async list(query: SessionListQuery = {}): Promise<Page<SessionSummary>> {
		return await this.repos.sessions.list({
			actor: query.actor,
			includeEmpty: query.includeEmpty,
			limit: Math.min(query.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE),
			offset: Math.max(query.offset ?? 0, 0)
		});
	}

	async actors(): Promise<string[]> {
		return await this.repos.sessions.actors();
	}

	async get(id: string, paging?: Paging): Promise<SessionDetail> {
		const session = await this.repos.sessions.find(id);
		if (!session) throw new NotFoundError('Session', id);
		return { session, activity: await this.activity.forSession(id, paging) };
	}

	/** The previous session with activity; the caller's own session is skipped. */
	async last(query: LastSessionQuery = {}): Promise<SessionDetail | null> {
		const { repos } = this;
		const id = await repos.sessions.latestId({
			actor: query.actor,
			projectId: query.project
				? (await requireProject(this.planning, query.project)).id
				: undefined,
			excludeId: currentSessionId()
		});
		return id ? await this.get(id, { limit: query.limit, offset: query.offset }) : null;
	}

	/** Without an id the summary goes to the session of the current MCP request. */
	async setSummary(id: string | undefined, summary: string): Promise<SessionSummary> {
		const target = id ?? currentSessionId();
		if (!target)
			throw new InvalidInputError(
				'This call is not part of an agent session. Pass `session`, or call it over MCP after initialize.'
			);
		const { sessions } = this.repos;
		if (!(await sessions.exists(target))) throw new NotFoundError('Session', target);
		await sessions.setSummary(target, summarySchema.parse(summary).trim() || null);
		return (await sessions.find(target))!;
	}
}
