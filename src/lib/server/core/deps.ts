import type { Db } from '../db/connection.ts';
import type { EventBus } from './events.ts';

export interface ServiceDeps {
	db: Db;
	events: EventBus;
}
