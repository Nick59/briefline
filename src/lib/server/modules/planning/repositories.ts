import type { CommentRepository } from '../comments/repository.ts';
import type { EpicRepository } from '../epics/repository.ts';
import type { ProjectRepository } from '../projects/repository.ts';
import type { QuestionRepository } from '../questions/repository.ts';
import type { SpecRepository } from '../specs/repository.ts';
import type { TaskRepository } from '../tasks/repository.ts';

/** The repositories of the Planning slice. Only Planning services may hold them. */
export interface PlanningRepositories {
	projects: ProjectRepository;
	epics: EpicRepository;
	tasks: TaskRepository;
	specs: SpecRepository;
	questions: QuestionRepository;
	comments: CommentRepository;
}
