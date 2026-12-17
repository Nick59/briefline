import { STAGES, type Stage } from '#lib/shared/domain/constants.ts';
import type { Task } from '#lib/shared/domain/types.ts';

/** A task belongs to a stage once every earlier stage is done, as the server requires to start it. */
export const reachedStage = (task: Pick<Task, 'stages'>, stage: Stage) =>
	STAGES.slice(0, STAGES.indexOf(stage)).every((s) => task.stages[s] === 'done');
