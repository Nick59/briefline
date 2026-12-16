import type { BoardRepository } from './repository.ts';
import type { ViewsRepository } from './views-repository.ts';
import type { StampsRepository } from './stamps-repository.ts';

/** The repositories of the Boards slice. Only Boards services may hold them. */
export interface BoardsRepositories {
	items: BoardRepository;
	stamps: StampsRepository;
	views: ViewsRepository;
}
