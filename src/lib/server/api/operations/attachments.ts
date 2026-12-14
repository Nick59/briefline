import { z } from 'zod';
import { uploadAttachmentSchema, attachmentTargetSchema } from '#lib/shared/domain/schemas.ts';
import { existsSync, readFileSync } from 'node:fs';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { decodeBase64 } from './shared.ts';
import { defineOperation, type Operation } from '../operation.ts';

export const attachmentsOperations: Operation[] = [
	defineOperation({
		name: 'upload_attachment',
		method: 'POST',
		path: '/attachments',
		tag: 'Attachments',
		summary: 'Upload an image and get markdown to embed it',
		description:
			'Upload an image (e.g. a screenshot) and paste the returned `markdown` into a spec, task description or comment. PNG, JPEG, GIF or WebP up to 10 MB, sent base64 encoded in `data`; the type is detected from the bytes. The image is attached to the target and deleted with it.',
		input: uploadAttachmentSchema,
		successStatus: 201,
		run: (app, { target, filename, data }, { actor }) =>
			app.attachments.upload({ target, filename, data: decodeBase64(data) }, actor)
	}),
	defineOperation({
		name: 'list_attachments',
		method: 'GET',
		path: '/attachments',
		tag: 'Attachments',
		summary: 'List the images uploaded to a project, task or spec',
		description:
			'Pass type (project, task or spec) and id as query parameters over REST, or target over MCP. A project lists only its own images, not those of its tasks and specs.',
		input: z.object({
			target: attachmentTargetSchema.optional(),
			type: attachmentTargetSchema.shape.type.optional(),
			id: attachmentTargetSchema.shape.id.optional()
		}),
		run: async (app, { target, type, id }) => {
			const resolved = target ?? (type && id ? { type, id } : null);
			if (!resolved) throw new InvalidInputError('Give a target (type and id)');
			return (await app.attachments.list(resolved)).map((a) => ({
				id: a.id,
				url: `/attachments/${a.id}`,
				markdown: `![${a.filename.replace(/[[\]]/g, '')}](/attachments/${a.id})`,
				filename: a.filename,
				mime: a.mime,
				size: a.size,
				uploadedBy: a.uploadedBy,
				createdAt: a.createdAt
			}));
		}
	}),
	defineOperation({
		name: 'get_attachment',
		method: 'GET',
		path: '/attachments/{attachment}',
		tag: 'Attachments',
		summary: 'Get an uploaded image',
		description:
			'Over MCP returns the image itself so you can see it; over REST returns the metadata with the bytes base64 encoded in `data`. Find ids with list_attachments.',
		input: z.object({ attachment: z.string().min(1).describe('Attachment id') }),
		mcp: {
			content: (value) => {
				const { data, ...meta } = value as { data: string; mime: string };
				return [
					{ type: 'image', data, mimeType: meta.mime },
					{ type: 'text', text: JSON.stringify(meta, null, 2) }
				];
			}
		},
		run: async (app, { attachment }) => {
			const a = await app.attachments.get(attachment);
			const file = app.attachments.path(a.id);
			if (!existsSync(file)) throw new NotFoundError('Attachment', a.id);
			return {
				id: a.id,
				filename: a.filename,
				mime: a.mime,
				size: a.size,
				uploadedBy: a.uploadedBy,
				createdAt: a.createdAt,
				url: `/attachments/${a.id}`,
				data: readFileSync(file).toString('base64')
			};
		}
	}),
	defineOperation({
		name: 'delete_attachment',
		mcp: { excluded: true },
		method: 'DELETE',
		path: '/attachments/{attachment}',
		tag: 'Attachments',
		summary: 'Delete an uploaded image',
		description: 'Markdown that still points at the image will show a broken image.',
		input: z.object({ attachment: z.string().min(1).describe('Attachment id') }),
		run: async (app, { attachment }, { actor }) => {
			await app.attachments.delete(attachment, actor);
			return { deleted: true };
		}
	})
];
