import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '#lib/server/core/errors.ts';
import { POST } from './+server.ts';

const { markViewed } = vi.hoisted(() => ({ markViewed: vi.fn() }));
vi.mock('#lib/server/runtime.ts', () => ({ app: () => ({ specs: { markViewed } }) }));

function postViewed(restAuth: App.Locals['restAuth']) {
	return POST({
		locals: { restAuth, viewer: null },
		params: { spec: 'spec-id' }
	} as Parameters<typeof POST>[0]);
}

describe('mark a spec viewed', () => {
	beforeEach(() => {
		markViewed.mockReset();
	});

	it('marks the spec identified in the path for a browser session', async () => {
		const response = await postViewed('session');

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ viewed: true });
		expect(markViewed).toHaveBeenCalledWith('spec-id');
	});

	it.each(['bearer', null] as const)('rejects authentication mode %s', async (mode) => {
		const response = await postViewed(mode);

		expect(response.status).toBe(403);
		expect(markViewed).not.toHaveBeenCalled();
	});

	it('returns a JSON error for a spec the viewer cannot find', async () => {
		markViewed.mockRejectedValue(new NotFoundError('spec', 'spec-id'));

		const response = await postViewed('session');

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({ error: { code: 'not_found' } });
	});
});
