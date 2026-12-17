import type { ArtifactDocRepository } from './repository.ts';

/** The repositories of the Artifacts slice. Only Artifacts services may hold them. */
export interface ArtifactsRepositories {
	docs: ArtifactDocRepository;
}
