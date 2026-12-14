import type { Db } from '../db/connection.ts';
import { currentTransport } from './operation-context.ts';
import { systemSource } from './viewer.ts';
import type { Stage, WorkStatus } from '#lib/shared/domain/constants.ts';

export type Transport = 'mcp';

interface Scope {
	projectId: string;
	epicId: string | null;
	taskId: string | null;
	/** Null for internal work, which carries a `source` instead. */
	actor: string | null;
	/** The internal job behind the event, set from the execution context; never chosen by a caller. */
	source?: string;
	/** Set from the operation that caused the event; absent for dashboard and background work. */
	transport?: Transport;
}

export type DomainEvent = Scope &
	(
		| { type: 'project.created' | 'project.updated'; data: { name: string } }
		| {
				type: 'epic.created' | 'epic.updated' | 'epic.deleted';
				data: { key: string; title: string; fields?: string[] };
		  }
		| {
				type: 'task.created' | 'task.updated' | 'task.deleted';
				data: { key: string; title: string; fields?: string[] };
		  }
		| {
				type: 'task.cancelled';
				data: { key: string; title: string; reason?: string };
		  }
		| { type: 'task.restored'; data: { key: string; title: string } }
		| { type: 'task.blocked'; data: { key: string; title: string; reason?: string } }
		| { type: 'task.unblocked'; data: { key: string; title: string } }
		| {
				type: 'task.commented' | 'task.comment_updated' | 'task.comment_deleted';
				data: { key: string; title: string; commentId: string; body: string };
		  }
		| {
				type: 'task.stage_changed';
				data: {
					key: string;
					title: string;
					stage: Stage;
					from: WorkStatus;
					to: WorkStatus;
					note?: string;
				};
		  }
		| {
				type: 'spec.created' | 'spec.updated' | 'spec.deleted' | 'spec.translated';
				/** key is the task key for a task spec, the epic key for an epic spec, else the project key. */
				data: { key?: string; title: string };
		  }
		| {
				type:
					| 'question.added'
					| 'question.updated'
					| 'question.answered'
					| 'question.ignored'
					| 'question.reopened'
					| 'question.replied'
					| 'question.deleted';
				/**
				 * key is the epic key; title is the first question; count is how many were added.
				 * question and answer are the full texts, questionId and questionIds name the rows.
				 */
				data: {
					key: string;
					title: string;
					count?: number;
					questionId?: string;
					questionIds?: string[];
					question?: string;
					answer?: string;
					body?: string;
				};
		  }
		| {
				type: 'attachment.added' | 'attachment.deleted';
				/** key is the task key, or the epic key for an epic spec; title is the task or spec title. */
				data: {
					attachmentId: string;
					filename: string;
					size: number;
					mime: string;
					target: { type: 'project' | 'task' | 'spec'; id: string };
					key?: string;
					title?: string;
				};
		  }
		| {
				type: 'ticket.synced' | 'ticket.sync_failed';
				data: { provider: string; key: string; error?: string };
		  }
	);

export type DomainEventType = DomainEvent['type'];
type Listener = (event: DomainEvent) => void | Promise<void>;

export interface SubscribeOptions {
	/** Run after the emitting transaction commits instead of inside it. */
	afterCommit?: boolean;
}

const PASS_THROUGH: Pick<Db, 'transaction' | 'afterCommit'> = {
	transaction: (fn) => fn(),
	afterCommit: async (fn) => {
		await fn();
	}
};

export class EventBus {
	#listeners = new Map<Listener, SubscribeOptions>();

	constructor(private readonly db: Pick<Db, 'transaction' | 'afterCommit'> = PASS_THROUGH) {}

	subscribe(listener: Listener, options: SubscribeOptions = {}): () => void {
		this.#listeners.set(listener, options);
		return () => this.#listeners.delete(listener);
	}

	/** Listeners run one after another, so the caller's transaction and ordering cover their work. */
	async emit(raw: DomainEvent): Promise<void> {
		const transport = raw.transport ?? currentTransport();
		const source = systemSource();
		const event = {
			...raw,
			...(transport && { transport }),
			...(source && { source, actor: null })
		} as DomainEvent;
		// One transaction around the listeners, so a data change and the activity entry it causes commit together.
		await this.db.transaction(async () => {
			for (const [listener, { afterCommit }] of this.#listeners) {
				// An in-transaction failure must abort the whole change: Postgres has already marked the transaction failed.
				if (!afterCommit) {
					await listener(event);
					continue;
				}
				await this.db.afterCommit(async () => {
					try {
						await listener(event);
					} catch (error) {
						console.error(`[events] listener failed for ${event.type}`, error);
					}
				});
			}
		});
	}
}
