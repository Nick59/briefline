import { afterEach, expect, it, vi } from 'vitest';
import { requestOperation } from './api-request.ts';

afterEach(() => vi.unstubAllGlobals());

function mockRequest(response: Response) {
	const fetch = vi.fn().mockResolvedValue(response);
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

it('encodes query parameters and forwards cancellation without a GET body', async () => {
	const fetch = mockRequest(Response.json([]));
	const { signal } = new AbortController();
	await requestOperation('find_tickets', { query: 'A & B', limit: 8, project: undefined }, signal);
	expect(fetch).toHaveBeenCalledWith('/api/v1/tickets/search?query=A+%26+B&limit=8', {
		method: 'GET',
		signal
	});
});

it('moves identifiers into the path and preserves the remaining JSON fields', async () => {
	const fetch = mockRequest(Response.json({ id: 'item' }, { status: 201 }));
	const data = { active: false, value: null };
	const input = { spec: 'abc', collection: 'notes', doc: 'item', data };
	expect(await requestOperation('set_artifact_doc', input)).toEqual({ id: 'item' });
	expect(fetch).toHaveBeenCalledWith('/api/v1/specs/abc/data/notes/item', {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ data })
	});
	expect(input.doc).toBe('item');
});

it('sends a bodyless DELETE and surfaces the API error', async () => {
	const fetch = mockRequest(Response.json({ error: { message: 'Unknown task' } }, { status: 404 }));
	await expect(requestOperation('delete_task', { task: 'A#1' })).rejects.toThrow('Unknown task');
	expect(fetch).toHaveBeenCalledWith('/api/v1/tasks/A%231', { method: 'DELETE' });
});

it.each([undefined, '', '.', '..', '../123', '%2e%2e', 'foo\\bar'])(
	'rejects invalid path segments (%s) before fetching',
	async (doc) => {
		const fetch = mockRequest(Response.json({}));
		await expect(
			requestOperation('delete_artifact_doc', { spec: 'abc', collection: 'notes', doc })
		).rejects.toThrow('Invalid path parameter');
		expect(fetch).not.toHaveBeenCalled();
	}
);
