import type { RequestHandler } from './$types';
import { toFailure } from '#lib/server/api/execute.ts';
import { errorResponse } from '#lib/server/http/responses.ts';
import { app } from '#lib/server/runtime.ts';

export const POST: RequestHandler = async ({ locals, params }) => {
	if (locals.restAuth !== 'session') {
		return errorResponse(403, 'forbidden', 'A browser session is required to mark a spec viewed');
	}

	try {
		await app().specs.markViewed(params.spec);
		return Response.json({ viewed: true });
	} catch (error) {
		const failure = toFailure(error);
		return Response.json(failure.body, { status: failure.status });
	}
};
