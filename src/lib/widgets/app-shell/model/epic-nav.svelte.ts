import { onMount } from 'svelte';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import type { EpicSummary, Project } from '#lib/shared/domain/types.ts';
import { useEpicOrder } from '#lib/features/reorder-epics/index.ts';
import { pathIsWithin } from '#lib/shared/lib/path-match.ts';
import { readStored, writeStored } from '#lib/shared/lib/local-storage.ts';
import { Sortable } from '#lib/shared/lib/dnd/index.ts';

export const EPIC_ZONE = 'nav-epics';
const HIDE_DONE_KEY = 'briefline:sidebar-hide-done';
const isDone = (epic: EpicSummary) => epic.progress.status === 'done';

/** Order, done-filter and drag state of the epic list under the active project. */
export function useEpicNav(
	activeEpics: () => EpicSummary[],
	activeProject: () => Pick<Project, 'key' | 'teamSlug'> | null
) {
	const epicOrder = useEpicOrder(activeEpics);
	let hideDone = $state(true);

	onMount(() => {
		hideDone = readStored(HIDE_DONE_KEY) !== '0';
	});

	function epicPathMatches(epic: EpicSummary) {
		const project = activeProject();
		return (
			project !== null &&
			pathIsWithin(
				page.url.pathname,
				resolve('/projects/[team]/[project]/epics/[epic]', {
					team: project.teamSlug,
					project: project.key,
					epic: epic.key
				})
			)
		);
	}

	// The open epic stays listed even when done epics are hidden, so the active item is visible.
	const visibleEpics = $derived(
		epicOrder.epics.filter((epic) => !hideDone || !isDone(epic) || epicPathMatches(epic))
	);
	const hasDone = $derived(epicOrder.epics.some(isDone));

	function move(id: string, beforeId: string | null) {
		if (beforeId !== null) return epicOrder.move(id, beforeId);
		// An end-of-list drop lands right after the last visible epic, ahead of any hidden ones after it.
		const lastVisible = visibleEpics.at(-1);
		const full = epicOrder.epics;
		const next = lastVisible ? full[full.findIndex((e) => e.id === lastVisible.id) + 1] : undefined;
		return epicOrder.move(id, next?.id ?? null);
	}

	const sortable = new Sortable({ ondrop: ({ id, beforeId }) => move(id, beforeId) });
	const dropBefore = $derived(sortable.active ? sortable.over?.beforeId : undefined);

	return {
		sortable,
		move,
		get epics() {
			return epicOrder.epics;
		},
		get visibleEpics() {
			return visibleEpics;
		},
		get hasDone() {
			return hasDone;
		},
		get hideDone() {
			return hideDone;
		},
		get dropBefore() {
			return dropBefore;
		},
		toggleHideDone() {
			hideDone = !hideDone;
			writeStored(HIDE_DONE_KEY, hideDone ? '1' : '0');
		}
	};
}

export type EpicNav = ReturnType<typeof useEpicNav>;
