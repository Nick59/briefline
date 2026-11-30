import * as env from '$app/env/private';
import { readConfig } from './config.ts';
import { createContainer, type Container } from './container.ts';
import { openDatabase } from './db/connection.ts';
import { installContainer, liveState } from './live.ts';
import { seedDemo } from './seed.ts';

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
		await created.attachments.sweepOrphans();
		created.ticketPull.start();
		if (config.seedDemo) await seedDemo(created);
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

export function apiToken(): string | null {
	return readConfig(env).apiToken;
}
