import { existsSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { execute } from '../../api/execute.ts';
import { operationsByName } from '../../api/operations/index.ts';
import { handleMcp } from '../../mcp/handler.ts';
import { serveAttachment, uploadFromForm } from '../../http/attachments.ts';
import { SYNC_TRIGGERS } from '../ticketing/service.ts';
import { testApp } from '../../testing/app.ts';
import {
	detectImageMime,
	MAX_ATTACHMENT_BYTES,
	ORPHAN_MIN_AGE_MS,
	sanitizeFilename
} from './service.ts';

const age = (path: string) => {
	const old = new Date(Date.now() - ORPHAN_MIN_AGE_MS - 1000);
	utimesSync(path, old, old);
};

const PNG = Buffer.concat([
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
	Buffer.from('rest-of-image')
]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

async function setup() {
	const ctx = await testApp();
	const { app } = ctx;
	await app.projects.create({ key: 'shop', name: 'Shop' }, 'test');
	await app.epics.create('SHOP', { title: 'Checkout', tasks: [{ title: 'One' }] }, 'test');
	const spec = await app.specs.createForProject('SHOP', { title: 'Plan', content: '' }, 'test');
	return { ...ctx, spec };
}

describe('image detection', () => {
	it('detects images by their bytes', () => {
		expect(detectImageMime(PNG)).toBe('image/png');
		expect(detectImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
		expect(detectImageMime(Buffer.from('GIF89a....'))).toBe('image/gif');
		expect(detectImageMime(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
		expect(detectImageMime(SVG)).toBeNull();
		expect(detectImageMime(Buffer.from('hello'))).toBeNull();
	});

	it('sanitizes file names', () => {
		expect(sanitizeFilename('../../etc/pass\u0000wd.png')).toBe('passwd.png');
		expect(sanitizeFilename('C:\\x\\shot.png')).toBe('shot.png');
		expect(sanitizeFilename('a'.repeat(300))).toHaveLength(200);
		expect(sanitizeFilename('  ')).toBe('image');
	});
});

describe('attachment service', () => {
	it('stores the file and returns embeddable markdown', async () => {
		const { app } = await setup();
		const result = await app.attachments.upload(
			{ target: { type: 'task', id: 'SHOP-1' }, filename: 'shot [1].png', data: PNG },
			'nick'
		);
		expect(result).toMatchObject({
			url: `/attachments/${result.id}`,
			markdown: `![shot 1.png](/attachments/${result.id})`,
			size: PNG.length,
			mime: 'image/png'
		});
		expect(readFileSync(app.attachments.path(result.id))).toEqual(PNG);
		expect(await app.attachments.list({ type: 'task', id: 'SHOP-1' })).toHaveLength(1);
		expect(await app.attachments.list({ type: 'project', id: 'SHOP' })).toHaveLength(0);
	});

	it('rejects svg, text, a spoofed type, empty files and oversized files', async () => {
		const { app } = await setup();
		const target = { type: 'project', id: 'SHOP' } as const;
		for (const data of [SVG, Buffer.from('plain text'), Buffer.alloc(0)]) {
			await expect(
				app.attachments.upload({ target, filename: 'a.png', data }, 'n')
			).rejects.toThrow(/image|empty/);
		}
		const big = Buffer.concat([PNG, Buffer.alloc(MAX_ATTACHMENT_BYTES)]);
		await expect(
			app.attachments.upload({ target, filename: 'a.png', data: big }, 'n')
		).rejects.toThrow(/larger/);
	});

	it('removes files after the owner is deleted, and on delete', async () => {
		const { app, spec } = await setup();
		const up = async (type: 'project' | 'task' | 'spec', id: string) =>
			(await app.attachments.upload({ target: { type, id }, filename: 'a.png', data: PNG }, 'n'))
				.id;
		const taskFile = await up('task', 'SHOP-1');
		const specFile = await up('spec', spec.id);
		const projectFile = await up('project', 'SHOP');
		const deletable = await up('project', 'SHOP');
		const exists = (id: string) => existsSync(app.attachments.path(id));
		for (const id of [taskFile, specFile, projectFile]) age(app.attachments.path(id));

		await app.attachments.delete(deletable, 'n');
		expect(exists(deletable)).toBe(false);

		await app.specs.delete(spec.id, 'n');
		expect([exists(specFile), exists(taskFile), exists(projectFile)]).toEqual([false, true, true]);
		await app.tasks.delete('SHOP-1', 'n');
		expect([exists(taskFile), exists(projectFile)]).toEqual([false, true]);
		await app.projects.delete('SHOP');
		expect(exists(projectFile)).toBe(false);
	});

	it('sweepOrphans removes old files without a row and keeps recent ones and those with a row', async () => {
		const { app } = await setup();
		const kept = (
			await app.attachments.upload(
				{ target: { type: 'project', id: 'SHOP' }, filename: 'a.png', data: PNG },
				'n'
			)
		).id;
		const orphan = app.attachments.path('orphan');
		const fresh = app.attachments.path('fresh-upload');
		writeFileSync(orphan, 'x');
		writeFileSync(fresh, 'x');
		age(orphan);
		await app.attachments.sweepOrphans();
		expect(existsSync(orphan)).toBe(false);
		expect(existsSync(fresh)).toBe(true);
		expect(existsSync(app.attachments.path(kept))).toBe(true);
	});
});

describe('attachment operations', () => {
	it('uploads, lists and deletes over the operations', async () => {
		const { app } = await setup();
		const run = async (name: string, input: object) =>
			(await execute(app, operationsByName.get(name)!, input, { actor: 'claude' })) as Promise<
				Record<string, unknown> & { id: string; markdown: string }
			>;
		const up = await run('upload_attachment', {
			target: { type: 'task', id: 'SHOP-1' },
			filename: 'screen.png',
			data: PNG.toString('base64')
		});
		expect(up.markdown).toBe(`![screen.png](/attachments/${up.id})`);
		const list = (await run('list_attachments', { type: 'task', id: 'SHOP-1' })) as unknown as {
			id: string;
		}[];
		expect(list.map((a) => a.id)).toEqual([up.id]);
		await run('delete_attachment', { attachment: up.id });
		expect(await run('list_attachments', { target: { type: 'task', id: 'SHOP-1' } })).toEqual([]);
		await expect(
			run('upload_attachment', {
				target: { type: 'task', id: 'SHOP-1' },
				filename: 'x.svg',
				data: SVG.toString('base64')
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('uploads through an MCP tool call', async () => {
		const { app } = await setup();
		const reply = (await handleMcp(
			app,
			{
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: {
					name: 'upload_attachment',
					arguments: {
						target: { type: 'project', id: 'SHOP' },
						filename: 'a.png',
						data: PNG.toString('base64')
					}
				}
			},
			'claude'
		)) as { result: { structuredContent: { markdown: string } } };
		expect(reply.result.structuredContent.markdown).toMatch(/^!\[a\.png\]\(\/attachments\//);
	});
});

interface McpResult {
	content: { type: string; data: string; mimeType: string }[];
	structuredContent: object;
}

describe('get_attachment', () => {
	const mcp = async (app: Awaited<ReturnType<typeof setup>>['app'], name: string, args: object) =>
		(await handleMcp(
			app,
			{ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
			'claude'
		)) as Promise<{ result: McpResult }>;

	it('returns an image block over MCP and base64 data over operations', async () => {
		const { app } = await setup();
		const { id } = await app.attachments.upload(
			{ target: { type: 'task', id: 'SHOP-1' }, filename: 'a.png', data: PNG },
			'n'
		);
		const { result } = await mcp(app, 'get_attachment', { attachment: id });
		expect(result.content[0].type).toBe('image');
		expect(result.content[0].mimeType).toBe('image/png');
		expect(Buffer.from(result.content[0].data, 'base64')).toEqual(PNG);
		expect(result.structuredContent).toMatchObject({ id, mime: 'image/png' });
		expect(result.structuredContent).not.toHaveProperty('data');
		const rest = (await execute(
			app,
			operationsByName.get('get_attachment')!,
			{ attachment: id },
			{
				actor: 'x'
			}
		)) as { data: string };
		expect(rest.data).toBe(PNG.toString('base64'));
	});

	it('is not_found for an unknown id and a missing file', async () => {
		const { app } = await setup();
		const { id } = await app.attachments.upload(
			{ target: { type: 'task', id: 'SHOP-1' }, filename: 'a.png', data: PNG },
			'n'
		);
		const get = (attachment: string) =>
			execute(app, operationsByName.get('get_attachment')!, { attachment }, { actor: 'x' });
		await expect(get('nope')).rejects.toMatchObject({ status: 404 });
		rmSync(app.attachments.path(id));
		await expect(get(id)).rejects.toMatchObject({ status: 404 });
	});

	it('lists list_attachments in tools/list', async () => {
		const { app } = await setup();
		const { result } = (await handleMcp(
			app,
			{ jsonrpc: '2.0', id: 1, method: 'tools/list' },
			'claude'
		)) as { result: { tools: { name: string }[] } };
		const names = result.tools.map((t) => t.name);
		expect(names).toContain('list_attachments');
		expect(names).toContain('get_attachment');
	});
});

describe('attachment http', () => {
	it('serves the bytes with safe headers and 404s for unknown ids', async () => {
		const { app } = await setup();
		const { id } = await app.attachments.upload(
			{ target: { type: 'project', id: 'SHOP' }, filename: 'shot ü.png', data: PNG },
			'n'
		);
		const res = await serveAttachment(app, id);
		expect(res.status).toBe(200);
		expect(Buffer.from(await res.arrayBuffer())).toEqual(PNG);
		expect(res.headers.get('content-type')).toBe('image/png');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
		expect(res.headers.get('content-security-policy')).toBe("default-src 'none'");
		expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
		expect(res.headers.get('content-disposition')).toBe(
			"inline; filename*=UTF-8''shot%20%C3%BC.png"
		);
		expect((await serveAttachment(app, 'nope')).status).toBe(404);
		expect((await serveAttachment(app, '../../etc/passwd')).status).toBe(404);
	});

	it('accepts a multipart upload and rejects a non-image', async () => {
		const { app } = await setup();
		const post = async (file: Blob, name: string) => {
			const form = new FormData();
			form.set('file', file, name);
			form.set('targetType', 'task');
			form.set('targetId', 'SHOP-1');
			return await uploadFromForm(
				app,
				new Request('http://x/attachments', { method: 'POST', body: form })
			);
		};
		const ok = await post(new Blob([PNG], { type: 'image/png' }), 'a.png');
		expect(ok.status).toBe(201);
		expect(((await ok.json()) as { markdown: string }).markdown).toContain('/attachments/');
		const bad = await post(new Blob([SVG], { type: 'image/png' }), 'a.png');
		expect(bad.status).toBe(400);
	});
});

describe('attachment activity', () => {
	const entries = async (app: Awaited<ReturnType<typeof setup>>['app'], action: string) =>
		(await app.activity.list({ project: 'SHOP' })).items.filter((i) => i.action === action);
	const up = (
		app: Awaited<ReturnType<typeof setup>>['app'],
		type: 'project' | 'task' | 'spec',
		id: string
	) => app.attachments.upload({ target: { type, id }, filename: 'shot.png', data: PNG }, 'claude');

	it('records an upload on a task with its ids and message', async () => {
		const { app } = await setup();
		const task = await app.tasks.get('SHOP-1');
		const result = await up(app, 'task', 'SHOP-1');
		const [entry] = await entries(app, 'attachment.added');
		expect(entry).toMatchObject({
			actor: 'claude',
			taskId: task.id,
			epicId: task.epicId,
			message: 'Added image “shot.png” to SHOP-1 “One”',
			data: {
				attachmentId: result.id,
				filename: 'shot.png',
				size: PNG.length,
				mime: 'image/png',
				target: { type: 'task', id: task.id },
				key: 'SHOP-1',
				title: 'One'
			}
		});
	});

	it('records uploads on a spec and on a project', async () => {
		const { app, spec } = await setup();
		await up(app, 'spec', spec.id);
		await up(app, 'project', 'SHOP');
		const messages = (await entries(app, 'attachment.added')).map((i) => i.message);
		expect(messages).toContain('Added image “shot.png” to spec “Plan”');
		expect(messages).toContain('Added image “shot.png” to project');
	});

	it('records a task spec under its task and epic', async () => {
		const { app } = await setup();
		const task = await app.tasks.get('SHOP-1');
		const taskSpec = await app.specs.createForTask(
			'SHOP-1',
			{ title: 'Notes', content: '' },
			'test'
		);
		await up(app, 'spec', taskSpec.id);
		const [entry] = await entries(app, 'attachment.added');
		expect(entry).toMatchObject({ taskId: task.id, epicId: task.epicId, data: { key: 'SHOP-1' } });
	});

	it('records uploads through the multipart route', async () => {
		const { app } = await setup();
		const form = new FormData();
		form.set('targetType', 'task');
		form.set('targetId', 'SHOP-1');
		form.set('file', new File([PNG], 'drop.png', { type: 'image/png' }));
		const res = await uploadFromForm(
			app,
			new Request('http://x/attachments', { method: 'POST', body: form })
		);
		expect(res.status).toBe(201);
		expect((await entries(app, 'attachment.added'))[0].message).toContain('“drop.png”');
	});

	it('records delete_attachment over the operations', async () => {
		const { app } = await setup();
		const { id } = await up(app, 'task', 'SHOP-1');
		await execute(
			app,
			operationsByName.get('delete_attachment')!,
			{ attachment: id },
			{ actor: 'claude' }
		);
		const [entry] = await entries(app, 'attachment.deleted');
		expect(entry).toMatchObject({
			actor: 'claude',
			message: 'Removed image “shot.png” from SHOP-1 “One”',
			data: { attachmentId: id }
		});
	});

	it('records nothing when the owner is deleted', async () => {
		const { app } = await setup();
		await up(app, 'task', 'SHOP-1');
		await app.tasks.delete('SHOP-1', 'n');
		expect(await entries(app, 'attachment.deleted')).toEqual([]);
	});

	it('does not trigger ticket sync', () => {
		expect(SYNC_TRIGGERS.has('attachment.added')).toBe(false);
		expect(SYNC_TRIGGERS.has('attachment.deleted')).toBe(false);
	});
});
