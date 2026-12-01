import type { PresenceSnapshot } from '#lib/shared/domain/presence.ts';
import type { PullMessage } from '#lib/shared/domain/pull-status.ts';
import { asSystem, currentViewer } from '../core/viewer.ts';
import type { DomainEvent } from '../core/events.ts';
import { liveState } from '../live.ts';
import { app } from '../runtime.ts';
import { formatSse, toLiveEvent } from '../modules/activity/live.ts';

const PING_MS = 25_000;

// Looked up once per event and shared by every open stream, so the queries do not grow with the streams.
const teamByEvent = new WeakMap<object, Promise<string | undefined>>();
const keyByEvent = new WeakMap<object, Promise<string | null>>();
const teamOf = (event: { projectId: string }) => {
	let team = teamByEvent.get(event);
	if (!team)
		teamByEvent.set(event, (team = asSystem(() => app().projects.teamIdOf(event.projectId))));
	return team;
};
const externalKeyOf = (event: DomainEvent) => {
	let key = keyByEvent.get(event);
	if (!key) keyByEvent.set(event, (key = asSystem(() => app().activity.externalKeyOf(event))));
	return key;
};

/** A server-sent event stream of live events for one project, or for every project when `projectId` is null. */
export async function liveEventStream(
	request: Request,
	projectId: string | null
): Promise<Response> {
	const encoder = new TextEncoder();
	let cleanup = () => {};
	// Events reach the bus in the publisher's context, so the subscriber's identity is fixed here.
	const { userId } = currentViewer();
	// Reloaded on every membership change, so leaving a team cuts the stream off before the next event.
	const loadTeams = () =>
		asSystem(async () => new Set((await app().users.viewerOf(userId))?.teamIds ?? []));
	let teams = loadTeams();
	// Same-commit hooks run in sequence: one macrotask later every one of them has fired, so a queued event sees the refresh.
	const settled = async () => {
		await new Promise((resolve) => setImmediate(resolve));
		await teams;
	};
	const visible = async (event: { projectId: string }) => {
		const team = await teamOf(event);
		return team !== undefined && (await teams).has(team);
	};

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (chunk: string) => {
				try {
					controller.enqueue(encoder.encode(chunk));
				} catch {
					cleanup();
				}
			};
			// Each stream drains its own queue, so a write never waits for its subscribers.
			let queue: Promise<void> = Promise.resolve();
			const unsubscribe = liveState().bus.subscribe((event) => {
				queue = queue
					.then(async () => {
						await settled();
						if (!(await visible(event))) return;
						const live = await asSystem(() => toLiveEvent(event, projectId, externalKeyOf));
						if (live) send(formatSse(live));
					})
					.catch((error) => console.error('[events] live delivery failed', error));
			});
			const onMembership = () => {
				teams = loadTeams();
			};
			liveState().memberships.add(onMembership);
			const onPresence = (snapshot: PresenceSnapshot, owner: string) => {
				if (owner === userId) send(`event: presence\ndata: ${JSON.stringify(snapshot)}\n\n`);
			};
			const onPull = (message: PullMessage) => {
				if (projectId !== null && message.projectId !== projectId) return;
				void settled()
					.then(() => visible(message))
					.then((ok) => {
						if (ok) send(`event: pull\ndata: ${JSON.stringify(message)}\n\n`);
					})
					.catch((error) => console.error('[events] live delivery failed', error));
			};
			liveState().presence.add(onPresence);
			liveState().pulls.add(onPull);
			const ping = setInterval(() => send('event: ping\ndata: \n\n'), PING_MS);
			cleanup = () => {
				unsubscribe();
				liveState().memberships.delete(onMembership);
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
