import * as env from '$app/env/private';
import { readConfig } from './config.ts';
import { createContainer, type Container } from './container.ts';
import { openDatabase } from './db/connection.ts';
import { asSystem } from './core/viewer.ts';
import { installContainer, liveState } from './live.ts';

const SWEEP_EVERY_MS = 60 * 60 * 1000;

// A plain module-level instance, so a re-evaluation after a code change builds a container from the new code.
let container: Container | undefined;
let starting: Promise<Container> | undefined;

/** Opens the database, migrates it and starts the background work. Safe to call repeatedly. */
export async function startApp(): Promise<Container> {
	if (container) return Promise.resolve(container);
	starting ??= (async () => {
		const config = readConfig(env);
		const created = installContainer(liveState(), () =>
			createContainer(openDatabase(config.databaseUrl), { config, env })
		);
		await created.db.migrate();
		await asSystem(() => created.attachments.sweepOrphans());
		let swept = 0;
		created.ticketPull.start(async () => {
			if (Date.now() - swept < SWEEP_EVERY_MS) return;
			swept = Date.now();
			await created.users.sweep();
		});
		container = created;
		return created;
	})().finally(() => (starting = undefined));
	return starting;
}

/** The application services. Throws until `startApp` has finished. */
export function app(): Container {
	if (!container) throw new Error('The application has not started: await startApp() first');
	return container;
}

export const apiToken = (): string | null => readConfig(env).apiToken;

/** Where links in emails point: the configured public URL, else the address the request came in on. */
export const baseUrl = (url: URL): string => (env.PM_PUBLIC_URL || url.origin).replace(/\/+$/, '');
