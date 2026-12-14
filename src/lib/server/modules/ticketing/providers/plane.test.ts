import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectProject, teamIdOf, testApp, type FetchCall } from '../../../testing/app.ts';
import type { RemoteTicket } from '../provider.ts';

const UUID = '3f1c2a5e-1111-4222-8333-444455556666';
const KEY = 'plane-secret-key-987';
const states = [{ id: 's1', name: 'Todo', group: 'unstarted' }];
const projects = [
	{ id: UUID, name: 'Software', identifier: 'SOFT' },
	{ id: 'other', name: 'Ops', identifier: 'OPS' }
];

async function setup(
	baseUrl: string | undefined,
	projectId: string,
	respond?: (call: FetchCall) => Response,
	env: Record<string, string> = {}
) {
	const ctx = await testApp(
		env,
		respond ??
			((call) =>
				call.url.endsWith('/states/')
					? Response.json({ results: states })
					: Response.json({ results: projects }))
	);
	await ctx.app.projects.create({ key: 'PMA', name: 'PM' }, 'test');
	await connectProject(
		ctx.app,
		'PMA',
		'plane',
		{ workspaceSlug: 'acme', projectId, ...(baseUrl ? { baseUrl } : {}) },
		{ secret: undefined }
	);
	return ctx;
}

afterEach(() => vi.restoreAllMocks());

describe('plane listStates', () => {
	it.each(['https://plane.example.com', 'https://plane.example.com/'])(
		'builds the states URL from %s',
		async (baseUrl) => {
			const { app, calls } = await setup(baseUrl, UUID, undefined, { PLANE_API_KEY: KEY });
			await app.connections.listStates(await teamIdOf(app, 'PMA'));
			expect(calls.map((c) => c.url)).toEqual([
				`https://plane.example.com/api/v1/workspaces/acme/projects/${UUID}/states/`
			]);
		}
	);

	it('extracts the UUID from a pasted Plane URL', async () => {
		const { app, calls } = await setup(
			undefined,
			` https://app.plane.so/acme/projects/${UUID}/issues/ `,
			undefined,
			{ PLANE_API_KEY: KEY }
		);
		await app.connections.listStates(await teamIdOf(app, 'PMA'));
		expect(calls[0].url).toBe(
			`https://api.plane.so/api/v1/workspaces/acme/projects/${UUID}/states/`
		);
	});

	it('resolves a project identifier to its UUID', async () => {
		const { app, calls } = await setup(undefined, 'soft', undefined, { PLANE_API_KEY: KEY });
		await app.connections.listStates(await teamIdOf(app, 'PMA'));
		expect(calls.map((c) => c.url)).toEqual([
			'https://api.plane.so/api/v1/workspaces/acme/projects/',
			`https://api.plane.so/api/v1/workspaces/acme/projects/${UUID}/states/`
		]);
	});

	it('rejects an unknown identifier without asking for states', async () => {
		const { app, calls } = await setup(undefined, 'NOPE', undefined, { PLANE_API_KEY: KEY });
		await expect(app.connections.listStates(await teamIdOf(app, 'PMA'))).rejects.toThrow(
			'Use the Plane project ID (UUID), not the identifier.'
		);
		expect(calls).toHaveLength(1);
	});

	it('refuses an empty project ID before any request', async () => {
		const { app, calls } = await setup(undefined, UUID, undefined, { PLANE_API_KEY: KEY });
		await expect(
			app.connections.listStates(await teamIdOf(app, 'PMA'), { target: { projectId: '  ' } })
		).rejects.toThrow(/Missing provider setting 'projectId'/);
		expect(calls).toHaveLength(0);
	});

	it('explains an HTML response with its status and hides the key', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { app } = await setup(
			'https://app.plane.so',
			UUID,
			() =>
				new Response('<!DOCTYPE html>\n<html>  app </html>', {
					headers: { 'content-type': 'text/html' }
				}),
			{ PLANE_API_KEY: KEY }
		);
		const error = await app.connections
			.listStates(await teamIdOf(app, 'PMA'))
			.catch((e: Error) => e);
		expect((error as Error).message).toBe(
			`Plane returned 200 text/html for GET https://app.plane.so/api/v1/workspaces/acme/projects/${UUID}/states/. Check the base URL and project ID.`
		);
		expect(String(warn.mock.calls[0][0])).toContain(
			'-> 200 text/html <!DOCTYPE html> <html> app </html>'
		);
		expect(JSON.stringify(warn.mock.calls) + (error as Error).message).not.toContain(KEY);
		const test = await app.connections.test((await app.connections.list())[0].id);
		expect(test.ok).toBe(false);
	});

	it('logs successful requests only when debugging is on', async () => {
		const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
		const quiet = (await setup(undefined, UUID, undefined, { PLANE_API_KEY: KEY })).app;
		await quiet.connections.listStates(await teamIdOf(quiet, 'PMA'));
		expect(debug).not.toHaveBeenCalled();
		const loud = (
			await setup(undefined, UUID, undefined, {
				PLANE_API_KEY: KEY,
				BRIEFLINE_DEBUG_TICKETING: '1'
			})
		).app;
		await loud.connections.listStates(await teamIdOf(loud, 'PMA'));
		expect(debug.mock.calls[0][0]).toMatch(
			/^\[ticketing\] Plane GET https:\/\/api\.plane\.so\S+ -> 200 \d+ms$/
		);
	});
});

describe('plane listProjects', () => {
	it('maps projects to id, name and identifier', async () => {
		const { app } = await setup(
			undefined,
			UUID,
			() => Response.json({ results: [{ ...projects[0], extra: 1 }] }),
			{ PLANE_API_KEY: KEY }
		);
		const connection = (await app.connections.list())[0];
		expect(await app.connections.listProjects(connection.id)).toEqual([projects[0]]);
		expect(app.ticketing.providers().find((p) => p.id === 'plane')?.supportsProjects).toBe(true);
	});
});

describe('plane fetchTicket html bodies', () => {
	async function fetchRemote(item: object, comments: object[]) {
		const { app } = await setup(
			undefined,
			UUID,
			(call) =>
				call.url.includes('/comments/')
					? Response.json({ results: comments })
					: Response.json({ id: 'wi', name: 'P', state: { id: 's1', group: 'started' }, ...item }),
			{ PLANE_API_KEY: KEY }
		);
		const resolved = (await app.connections.forProject(await app.projects.get('PMA')))!;
		return (): Promise<RemoteTicket> =>
			resolved.provider.fetchTicket!({
				...resolved.context,
				ref: { provider: 'plane', key: 'SOFT-1', url: null },
				mapped: null
			});
	}

	it('maps a comment that only has comment_html to plain text', async () => {
		const run = await fetchRemote({}, [
			{
				id: 'k1',
				comment_html: '<p>Fix &amp; ship</p><p>a&nbsp;&lt;b&gt;<br>&quot;it&#39;s&quot;</p>',
				created_at: '2026-01-01'
			}
		]);
		expect((await run()).comments[0].body).toBe('Fix & ship\na <b>\n"it\'s"');
	});

	it('maps a work item that only has description_html to a plain text description', async () => {
		const run = await fetchRemote(
			{ description_html: '<h2>Title</h2><ul><li>one</li><li>two</li></ul>' },
			[]
		);
		expect((await run()).description).toBe('Title\none\ntwo');
	});
});

describe('plane pushDescription', () => {
	it('PATCHes description_html with the code block intact', async () => {
		const { app, calls } = await setup(
			undefined,
			UUID,
			(call) =>
				call.url.includes('/work-items/')
					? Response.json({ id: 'issue-id' })
					: Response.json({ results: [] }),
			{ PLANE_API_KEY: KEY }
		);
		const resolved = (await app.connections.forProject(await app.projects.get('PMA')))!;
		await resolved.provider.pushDescription!(
			{
				...resolved.context,
				ref: { provider: 'plane', key: 'SOFT-1', url: null },
				mapped: null
			},
			'Run:\n\n```bash\necho "<hi>" && ls\n```\n\n<script>x</script>'
		);
		const patch = calls.find((c) => c.init.method === 'PATCH')!;
		expect(patch.url).toBe(
			`https://api.plane.so/api/v1/workspaces/acme/projects/${UUID}/issues/issue-id/`
		);
		const { description_html: html } = JSON.parse(String(patch.init.body));
		expect(html).toContain(
			'<pre><code class="language-bash">echo &quot;&lt;hi&gt;&quot; &amp;&amp; ls\n</code></pre>'
		);
		expect(html).not.toContain('<script>');
	});
});
