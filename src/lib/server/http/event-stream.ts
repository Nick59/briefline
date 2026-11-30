import type { PresenceSnapshot } from '#lib/shared/domain/presence.ts';
import type { PullMessage } from '#lib/shared/domain/pull-status.ts';
import { asSystem, currentViewer } from '../core/viewer.ts';
import { liveState } from '../live.ts';
import { app } from '../runtime.ts';
import { formatSse, toLiveEvent } from '../modules/activity/live.ts';

const PING_MS = 25_000;

/** A server-sent event stream of live events for one project, or for every project when `projectId` is null. */
export async function liveEventStream(
	request: Request,
	projectId: string | null
): Promise<Response> {
	const encoder = new TextEncoder();
	let cleanup = () => {};
	// Events reach the bus in the publisher's context, so the subscriber's identity is fixed here.
	const { userId, teamIds } = currentViewer();
	const teams = new Set(teamIds);
	const teamOf = new Map<string, string>();
	for (const project of await app().projects.list()) teamOf.set(project.id, project.teamId);
	const visible = (id: string) =>
		asSystem(async () => {
			let team = teamOf.get(id);
			if (!team) {
				team = await app().projects.teamIdOf(id);
				if (team) teamOf.set(id, team);
			}
			return team !== undefined && teams.has(team);
		});

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (chunk: string) => {
				try {
					controller.enqueue(encoder.encode(chunk));
				} catch {
					cleanup();
				}
			};
			const unsubscribe = liveState().bus.subscribe(async (event) => {
				if (!(await visible(event.projectId))) return;
				const live = await asSystem(() =>
					toLiveEvent(event, projectId, (e) => app().activity.externalKeyOf(e))
				);
				if (live) send(formatSse(live));
			});
			const onPresence = (snapshot: PresenceSnapshot, owner: string) => {
				if (owner === userId) send(`event: presence\ndata: ${JSON.stringify(snapshot)}\n\n`);
			};
			const onPull = (message: PullMessage) => {
				if (projectId !== null && message.projectId !== projectId) return;
				void visible(message.projectId).then((ok) => {
					if (ok) send(`event: pull\ndata: ${JSON.stringify(message)}\n\n`);
				});
			};
			liveState().presence.add(onPresence);
			liveState().pulls.add(onPull);
			const ping = setInterval(() => send('event: ping\ndata: \n\n'), PING_MS);
			cleanup = () => {
				unsubscribe();
				liveState().presence.delete(onPresence);
				liveState().pulls.delete(onPull);
				clearInterval(ping);
				try {
					controller.close();
				} catch {
					/* Already closed by the client. */
				}
			};
			request.signal.addEventListener('abort', cleanup, { once: true });
			send(': connected\n\n');
			onPresence(app().presence.snapshot(userId), userId);
		},
		cancel() {
			cleanup();
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no'
		}
	});
}
