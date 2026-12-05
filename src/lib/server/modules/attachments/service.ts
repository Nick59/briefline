import { currentAuthor } from '../../core/author.ts';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ServiceDeps } from '../../core/deps.ts';
import { InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import {
	requireEpic,
	requireProject,
	requireTask,
	type PlanningLookup
} from '../planning/lookup.ts';
import type { Attachment } from './repository.ts';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_FILENAME = 200;
// An upload writes its file before its row exists, so a sweep must leave recent files alone.
export const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000;

export type AttachmentTarget = { type: 'project' | 'task' | 'spec'; id: string };

export interface UploadedAttachment {
	id: string;
	url: string;
	markdown: string;
	size: number;
	mime: string;
}

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) =>
	bytes.every((byte, i) => data[offset + i] === byte);

/** Identifies the image from its bytes; the client's Content-Type and the extension are never trusted. */
export function detectImageMime(data: Uint8Array): string | null {
	if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
	if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
	if (startsWith(data, [0x47, 0x49, 0x46, 0x38]) && (data[4] === 0x37 || data[4] === 0x39)) {
		if (data[5] === 0x61) return 'image/gif';
	}
	// RIFF....WEBP
	if (startsWith(data, [0x52, 0x49, 0x46, 0x46]) && startsWith(data, [0x57, 0x45, 0x42, 0x50], 8)) {
		return 'image/webp';
	}
	return null;
}

export function sanitizeFilename(name: string): string {
	const base = name.split(/[\\/]/).pop() ?? '';
	// eslint-disable-next-line no-control-regex -- control characters are exactly what is stripped
	const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
	return (clean || 'image').slice(0, MAX_FILENAME);
}

export class AttachmentService {
	constructor(
		private readonly deps: ServiceDeps,
		private readonly planning: PlanningLookup,
		private readonly dir: string
	) {}

	async upload(
		input: { target: AttachmentTarget; filename: string; data: Uint8Array },
		actor: string
	): Promise<UploadedAttachment> {
		const { data } = input;
		if (data.length === 0) throw new InvalidInputError('The file is empty');
		if (data.length > MAX_ATTACHMENT_BYTES) {
			throw new InvalidInputError(
				`The file is larger than ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB`
			);
		}
		const mime = detectImageMime(data);
		if (!mime) {
			throw new InvalidInputError('Only PNG, JPEG, GIF and WebP images can be uploaded');
		}
		const owner = await this.#resolve(input.target);
		const filename = sanitizeFilename(input.filename);
		const attachment: Attachment = {
			id: newId(),
			...owner,
			filename,
			mime,
			size: data.length,
			sha256: createHash('sha256').update(data).digest('hex'),
			uploadedBy: currentAuthor(actor),
			createdAt: now()
		};

		mkdirSync(this.dir, { recursive: true });
		const path = this.path(attachment.id);
		const temp = `${path}.tmp-${newId()}`;
		writeFileSync(temp, data);
		renameSync(temp, path);
		try {
			await this.deps.repos.attachments.insert(attachment);
		} catch (error) {
			rmSync(path, { force: true });
			throw error;
		}
		await this.#emit('attachment.added', attachment, actor);
		return {
			id: attachment.id,
			url: `/attachments/${attachment.id}`,
			markdown: `![${filename.replace(/[[\]]/g, '')}](/attachments/${attachment.id})`,
			size: attachment.size,
			mime
		};
	}

	async list(target: AttachmentTarget): Promise<Attachment[]> {
		const { attachments } = this.deps.repos;
		const owner = await this.#resolve(target);
		if (target.type === 'task') return await attachments.listByTask(owner.taskId!);
		if (target.type === 'spec') return await attachments.listBySpec(owner.specId!);
		return await attachments.listByProject(owner.projectId);
	}

	async find(id: string): Promise<Attachment | undefined> {
		return await this.deps.repos.attachments.find(id);
	}

	async get(id: string): Promise<Attachment> {
		const attachment = await this.find(id);
		if (!attachment) throw new NotFoundError('Attachment', id);
		return attachment;
	}

	/** Absolute path of the stored bytes; only meaningful for an id that came from a row. */
	path(id: string): string {
		return join(this.dir, id);
	}

	async delete(id: string, actor: string) {
		const attachment = await this.get(id);
		await this.deps.repos.attachments.delete(id);
		rmSync(this.path(id), { force: true });
		await this.#emit('attachment.deleted', attachment, actor);
	}

	/** Removes files whose row is gone, e.g. after an owner was deleted and its rows cascaded. */
	async sweepOrphans(minAgeMs = ORPHAN_MIN_AGE_MS) {
		let names: string[];
		try {
			names = readdirSync(this.dir);
		} catch {
			return;
		}
		const known = await this.deps.repos.attachments.allIds();
		const cutoff = Date.now() - minAgeMs;
		for (const name of names) {
			if (known.has(name)) continue;
			const path = join(this.dir, name);
			try {
				if (statSync(path).mtimeMs <= cutoff) rmSync(path, { force: true });
			} catch {
				// Removed by a concurrent upload failure or sweep.
			}
		}
	}

	async #resolve({
		type,
		id
	}: AttachmentTarget): Promise<Pick<Attachment, 'projectId' | 'taskId' | 'specId'>> {
		if (type === 'project') {
			return {
				projectId: (await requireProject(this.planning, id)).id,
				taskId: null,
				specId: null
			};
		}
		if (type === 'task') {
			const task = await requireTask(this.planning, id);
			return {
				projectId: (await requireEpic(this.planning, task.epicId)).projectId,
				taskId: task.id,
				specId: null
			};
		}
		const spec = await this.planning.findSpec(id);
		if (!spec) throw new NotFoundError('Spec', id);
		const projectId = spec.projectId ?? (await requireEpic(this.planning, spec.epicId!)).projectId;
		return { projectId, taskId: null, specId: spec.id };
	}

	async #emit(
		type: 'attachment.added' | 'attachment.deleted',
		attachment: Attachment,
		actor: string
	) {
		const target: AttachmentTarget = attachment.taskId
			? { type: 'task', id: attachment.taskId }
			: attachment.specId
				? { type: 'spec', id: attachment.specId }
				: { type: 'project', id: attachment.projectId };
		let epicId: string | null = null;
		let taskId = attachment.taskId;
		let key: string | undefined;
		let title: string | undefined;
		if (attachment.taskId) {
			const task = await requireTask(this.planning, attachment.taskId);
			epicId = task.epicId;
			key = task.key;
			title = task.title;
		} else if (attachment.specId) {
			const spec = await this.planning.findSpec(attachment.specId);
			if (spec) {
				epicId = spec.epicId;
				taskId = spec.taskId;
				title = spec.title;
				key = spec.taskId
					? (await this.planning.findTask(spec.taskId))?.key
					: spec.epicId
						? (await this.planning.findEpic(spec.epicId))?.key
						: undefined;
			}
		}
		await this.deps.events.emit({
			type,
			projectId: attachment.projectId,
			epicId,
			taskId,
			actor,
			data: {
				attachmentId: attachment.id,
				filename: attachment.filename,
				size: attachment.size,
				mime: attachment.mime,
				target,
				...(key && { key }),
				...(title && { title })
			}
		});
	}
}
