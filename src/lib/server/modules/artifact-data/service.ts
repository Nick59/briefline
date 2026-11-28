import type { ServiceDeps } from '../../core/deps.ts';
import { ConflictError, InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import type { ArtifactDoc } from './repository.ts';

export const MAX_DOC_BYTES = 100_000;
// shortcut: a flat per-artifact cap, not per collection or per byte total; revisit if an artifact needs real volume.
export const MAX_DOCS_PER_ARTIFACT = 2000;
export const MAX_LIST = 500;

/** A small document store for HTML artifacts, kept in Briefline's own database. */
export class ArtifactDataService {
	constructor(private readonly deps: ServiceDeps) {}

	#artifact(specId: string) {
		const spec = this.deps.repos.specs.find(specId);
		if (!spec) throw new NotFoundError('Spec', specId);
		if (spec.kind !== 'artifact') throw new ConflictError(`Spec '${specId}' is not an artifact`);
		return spec;
	}

	get(specId: string, collection: string, id: string): ArtifactDoc {
		const spec = this.#artifact(specId);
		const doc = this.deps.repos.artifactData.find(spec.id, collection, id);
		if (!doc) throw new NotFoundError('Document', `${collection}/${id}`);
		return doc;
	}

	list(specId: string, collection: string, limit = MAX_LIST): ArtifactDoc[] {
		const spec = this.#artifact(specId);
		return this.deps.repos.artifactData.list(spec.id, collection, Math.min(limit, MAX_LIST));
	}

	set(specId: string, collection: string, id: string, data: unknown): ArtifactDoc {
		const spec = this.#artifact(specId);
		const json = JSON.stringify(data);
		if (json === undefined) throw new InvalidInputError('data must be JSON');
		if (Buffer.byteLength(json) > MAX_DOC_BYTES) {
			throw new InvalidInputError(`A document is limited to ${MAX_DOC_BYTES} bytes`);
		}
		const repo = this.deps.repos.artifactData;
		if (!repo.find(spec.id, collection, id) && repo.count(spec.id) >= MAX_DOCS_PER_ARTIFACT) {
			throw new ConflictError(`An artifact is limited to ${MAX_DOCS_PER_ARTIFACT} documents`);
		}
		const updatedAt = now();
		repo.upsert(spec.id, collection, id, json, updatedAt);
		return { collection, id, data: JSON.parse(json), updatedAt };
	}

	delete(specId: string, collection: string, id: string): void {
		const spec = this.#artifact(specId);
		if (!this.deps.repos.artifactData.delete(spec.id, collection, id)) {
			throw new NotFoundError('Document', `${collection}/${id}`);
		}
	}
}
