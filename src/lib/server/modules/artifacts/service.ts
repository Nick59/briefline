import { artifactNameSchema } from '#lib/shared/domain/schemas.ts';
import { ConflictError, InvalidInputError, NotFoundError } from '../../core/errors.ts';
import { now } from '../../core/ids.ts';
import type { PlanningLookup } from '../planning/lookup.ts';
import { MAX_DOC_BYTES, MAX_DOCS_PER_ARTIFACT, MAX_LIST } from './constants.ts';
import type { ArtifactsRepositories } from './repositories.ts';
import type { ArtifactDoc } from './repository.ts';

/** A small document store for HTML artifacts, kept in Briefline's own database. */
export class ArtifactService {
	constructor(
		private readonly repos: Pick<ArtifactsRepositories, 'docs'>,
		private readonly planning: PlanningLookup
	) {}

	async #artifact(specId: string) {
		const spec = await this.planning.findSpec(specId);
		if (!spec) throw new NotFoundError('Spec', specId);
		if (spec.kind !== 'artifact') throw new ConflictError(`Spec '${specId}' is not an artifact`);
		return spec;
	}

	async get(specId: string, collection: string, id: string): Promise<ArtifactDoc> {
		const names = artifactNames(collection, id);
		const spec = await this.#artifact(specId);
		const doc = await this.repos.docs.find(spec.id, names.collection, names.id);
		if (!doc) throw new NotFoundError('Document', `${collection}/${id}`);
		return doc;
	}

	async list(specId: string, collection: string, limit = MAX_LIST): Promise<ArtifactDoc[]> {
		const name = artifactNameSchema.parse(collection);
		const spec = await this.#artifact(specId);
		return this.repos.docs.list(spec.id, name, Math.min(limit, MAX_LIST));
	}

	async set(specId: string, collection: string, id: string, data: unknown): Promise<ArtifactDoc> {
		const names = artifactNames(collection, id);
		const spec = await this.#artifact(specId);
		const json = JSON.stringify(data);
		if (json === undefined) throw new InvalidInputError('data must be JSON');
		if (Buffer.byteLength(json) > MAX_DOC_BYTES) {
			throw new InvalidInputError(`A document is limited to ${MAX_DOC_BYTES} bytes`);
		}
		// Postgres jsonb refuses a NUL character.
		if (json.includes('\\u0000')) throw new InvalidInputError('data must not contain a NUL');
		const { docs } = this.repos;
		if (
			!(await docs.find(spec.id, names.collection, names.id)) &&
			(await docs.count(spec.id)) >= MAX_DOCS_PER_ARTIFACT
		) {
			throw new ConflictError(`An artifact is limited to ${MAX_DOCS_PER_ARTIFACT} documents`);
		}
		const updatedAt = now();
		await docs.upsert(spec.id, names.collection, names.id, json, updatedAt);
		return { ...names, data: JSON.parse(json), updatedAt };
	}

	async delete(specId: string, collection: string, id: string): Promise<void> {
		const names = artifactNames(collection, id);
		const spec = await this.#artifact(specId);
		if (!(await this.repos.docs.delete(spec.id, names.collection, names.id))) {
			throw new NotFoundError('Document', `${collection}/${id}`);
		}
	}
}

const artifactNames = (collection: string, id: string) => ({
	collection: artifactNameSchema.parse(collection),
	id: artifactNameSchema.parse(id)
});
