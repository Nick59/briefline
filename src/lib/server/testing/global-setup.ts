import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { newPglite, pgliteDb } from './pglite.ts';

declare module 'vitest' {
	export interface ProvidedContext {
		pgliteTemplate: string;
	}
}

/** Migrates once for the whole run; every worker boots its databases from this copy. */
export default async function setup(project: TestProject) {
	const client = newPglite();
	await pgliteDb(client).migrate();
	const dump = await client.dumpDataDir('none');
	await client.close();
	const file = join(mkdtempSync(join(tmpdir(), 'briefline-pglite-')), 'template.tar');
	writeFileSync(file, Buffer.from(await dump.arrayBuffer()));
	project.provide('pgliteTemplate', file);
}
