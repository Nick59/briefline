import { runOperation } from '#lib/shared/lib/run-operation.ts';
import { ARTIFACT_MESSAGE } from '../lib/artifact-srcdoc.ts';

const OPERATIONS = {
	get: 'get_artifact_doc',
	set: 'set_artifact_doc',
	list: 'list_artifact_docs',
	delete: 'delete_artifact_doc'
} as const;

type Method = keyof typeof OPERATIONS;

interface Call {
	[ARTIFACT_MESSAGE]?: string;
	id?: number;
	op?: string;
	collection?: unknown;
	doc?: unknown;
	data?: unknown;
}

/**
 * Answers the page's `window.briefline.db` calls for one artifact. The spec id never comes from the
 * message, so a page can only reach its own documents. Returns the function that stops listening.
 */
export function attachArtifactBridge(
	specId: () => string,
	frameWindow: () => Window | null | undefined
): () => void {
	async function answer(event: MessageEvent) {
		const message = event.data as Call | null;
		if (event.source !== frameWindow() || message?.[ARTIFACT_MESSAGE] !== 'call') return;
		const { id, op, collection, doc, data } = message;
		const reply = (body: object) =>
			frameWindow()?.postMessage({ [ARTIFACT_MESSAGE]: 'reply', id, ...body }, '*');
		if (!op || !Object.hasOwn(OPERATIONS, op))
			return reply({ ok: false, message: `Unknown operation '${String(op)}'` });
		const outcome = await runOperation<{ data?: unknown }>(
			OPERATIONS[op as Method],
			{ spec: specId(), collection, ...(doc === undefined ? {} : { doc }), data },
			{ refresh: false, silent: true }
		);
		if (outcome.ok)
			reply({ ok: true, result: op === 'get' ? outcome.result?.data : outcome.result });
		else if (op === 'get' && /not found/i.test(outcome.message)) reply({ ok: true, result: null });
		else reply({ ok: false, message: outcome.message });
	}
	const onMessage = (event: MessageEvent) => void answer(event);
	window.addEventListener('message', onMessage);
	return () => window.removeEventListener('message', onMessage);
}
