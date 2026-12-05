import { readFileSync, globSync } from 'node:fs';
import { basename } from 'node:path';
import { svelteAutofixer } from '@sveltejs/mcp';

const { version } = JSON.parse(readFileSync('node_modules/svelte/package.json', 'utf8'));
let failed = false;

for (const file of globSync('src/**/*.svelte').sort()) {
	const result = await svelteAutofixer({
		code: readFileSync(file, 'utf8'),
		filename: basename(file),
		desired_svelte_version: version,
		async: false
	});
	for (const issue of result.issues) console.log(`${file}: ${issue}`);
	for (const suggestion of result.suggestions) console.warn(`warning ${file}: ${suggestion}`);
	if (result.issues.length) failed = true;
}

process.exit(failed ? 1 : 0);
